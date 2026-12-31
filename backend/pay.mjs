// Dual Subtitles: Stripe checkout, return verification, webhook and portal.
import {
  json,
  htmlPage,
  TIERS,
  CHECKOUT_PLANS,
  paymentEnv,
  stripe,
  verifyStripeSignature,
  newId,
  siteOrigin,
  cookieValue,
  recordServerEvent,
} from "./core.mjs";

// Stable provider-order digest shared by checkout_started, purchase and refund.
async function orderDigest(provider, reference) {
  const bytes = new TextEncoder().encode(String(reference || ""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${provider}_order_${hex.slice(0, 32)}`;
}

// Same-site return path (owner-accounts.md, "The checkout path"): one leading
// "/", not "//" or "/\", no backslash, whitespace or control characters, no
// encoded separators or dot segments, and never an /api route.
function keptPath(value, siteOriginUrl) {
  if (typeof value !== "string" || !value) return null;
  const v = value.trim();
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return null;
  if (/[\\\s\u0000-\u001f\u007f]/.test(v)) return null;
  if (/%(2f|5c|00|0[0-9a-f]|1[0-9a-f])/i.test(v)) return null;
  if (/(^|\/)\.\.(\/|$)/.test(v.split("?")[0])) return null;
  try {
    const site = new URL(siteOriginUrl);
    const u = new URL(v, site);
    if (u.origin !== site.origin) return null;
    if (u.pathname.startsWith("/api/")) return null;
    return u.pathname + u.search;
  } catch {
    return null;
  }
}

// ---- Signed-in buyer binding ------------------------------------------------
// The platform auth kit stores sessions as shipsite_sessions(token_hash=sha256(token)).
async function sessionAccountId(request, env) {
  if (!env.DB) return { id: "", email: "" };
  const token = cookieValue(request, "shipsite_session");
  if (!token || !/^[A-Za-z0-9_-]{16,128}$/.test(token)) return { id: "", email: "" };
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const row = await env.DB.prepare(
      "SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? LIMIT 1"
    ).bind(hash).first();
    if (!row) return { id: "", email: "" };
    const raw = row.expires_at;
    let exp = typeof raw === "number" ? raw : Date.parse(String(raw || ""));
    if (typeof raw === "number" && exp < 1e12) exp *= 1000;
    if (!Number.isFinite(exp) || exp <= Date.now()) return { id: "", email: "" };
    return {
      id: String(row.user_sub || row.user_email || ""),
      email: String(row.user_email || ""),
    };
  } catch {
    return { id: "", email: "" };
  }
}

// ---- Checkout ---------------------------------------------------------------
export async function handleCheckout(request, env) {
  const url = new URL(request.url);
  const planId = (url.searchParams.get("plan") || "").trim();
  const plan = CHECKOUT_PLANS[planId];
  if (!plan) return json(400, { ok: false, error: "unknown_plan" });
  const pay = paymentEnv(env);
  if (!pay.secret || pay.provider !== "stripe") {
    return htmlPage(
      503,
      "Checkout is not available",
      "Payments are not connected on this site right now. You can still use the free tool in your browser.",
      "/#tool"
    );
  }
  if (!env.DB) {
    return htmlPage(503, "Checkout is not available", "The store could not be reached. Please try again shortly.", "/pricing/");
  }
  const origin = siteOrigin(request, env);
  const orderId = newId("ord_");
  const tier = TIERS[plan.tier];
  const isIntro = plan.tier === "pro" && plan.period === "monthly" && plan.introAmountCents;
  const buyer = await sessionAccountId(request, env);
  const accountId = buyer.id;
  const accountEmail = buyer.email;
  // Keep the page the buyer pressed buy on: ?from, else same-origin Referer, else /.
  let fromParam = url.searchParams.get("from");
  let refererPath = "";
  try {
    const ref = request.headers.get("referer");
    if (ref) {
      const r = new URL(ref);
      const site = new URL(origin);
      if (r.origin === site.origin) refererPath = r.pathname + r.search;
    }
  } catch { refererPath = ""; }
  const returnPath = keptPath(fromParam, origin) || keptPath(refererPath, origin) || "/";
  const cancelSep = returnPath.includes("?") ? "&" : "?";
  const cancelUrl = `${origin}${returnPath}${cancelSep}checkout=canceled&plan=${encodeURIComponent(planId)}`;
  const meta = {
    shipsite_project_id: env.SHIPSITE_PROJECT_ID || "",
    shipsite_tier_id: planId,
    shipsite_order_id: orderId,
    order_id: orderId,
  };
  const productName = `${tier.name} (${plan.period === "yearly" ? "yearly" : "monthly"}) – Dual Subtitles`;
  const params = {
    mode: "subscription",
    success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}&order=${encodeURIComponent(orderId)}`,
    cancel_url: cancelUrl,
    client_reference_id: orderId,
    metadata: meta,
    subscription_data: { metadata: meta },
    payment_intent_data: { metadata: meta },
    after_expiration: { recovery: { enabled: true } },
    consent_collection: { promotions: "auto" },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: plan.amountCents,
        recurring: { interval: plan.period === "yearly" ? "year" : "month" },
        product_data: { name: productName, metadata: meta },
      },
    }],
  };
  if (isIntro) {
    // First-month $2: a one-time coupon.
    const couponId = `ds-pro-intro-${pay.mode}`;
    const existing = await stripe(pay.secret, "GET", `coupons/${encodeURIComponent(couponId)}`);
    if (!existing.ok) {
      await stripe(pay.secret, "POST", "coupons", {
        id: couponId,
        amount_off: 700,
        currency: "usd",
        duration: "once",
        name: "Pro first month $2",
        metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID || "", shipsite_tier_id: "pro-intro" },
      });
    }
    params.discounts = [{ coupon: couponId }];
  }
  const session = await stripe(pay.secret, "POST", "checkout/sessions", params);
  if (!session.ok || !session.data?.id || !session.data?.url) {
    console.error("checkout_create_failed", session.status, session.data?.error?.message);
    return htmlPage(
      502,
      "Checkout could not start",
      "The payment provider did not respond. Please try again, or use the free tool meanwhile.",
      "/pricing/"
    );
  }
  const now = Date.now();
  try {
    await env.DB.prepare(
      "INSERT INTO orders (id, account_id, email, tier, period, amount_cents, currency, mode, status, provider_session_id, return_path, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)"
    )
      .bind(orderId, accountId || null, accountEmail || null, planId, plan.period, plan.amountCents, "usd", pay.mode, session.data.id, returnPath, now, now)
      .run();
  } catch (err) {
    console.error("order_store_failed", err && err.message);
  }
  await recordServerEvent(env, "checkout_started", "/pricing/", {
    plan_id: planId,
    ...(isIntro ? { offer_id: "pro-intro" } : {}),
    variant: "checkout",
    moment: "pricing",
    provider: "stripe",
    order_id: await orderDigest("stripe", session.data.id),
  });
  return new Response(null, { status: 303, headers: { Location: session.data.url, "Cache-Control": "no-store" } });
}

// Grant the order and activate the subscription row. Throws when a DB write
// fails so callers only acknowledge after it commits.
export async function grantOrder(env, order, verified) {
  const now = Date.now();
  const updated = await env.DB.prepare(
    "UPDATE orders SET status = 'paid', provider_subscription_id = ?, provider_customer_id = ?, updated_at_ms = ? WHERE id = ? AND status != 'paid'"
  )
    .bind(verified.subscriptionId || null, verified.customerId || null, now, order.id)
    .run();
  const granted = Number(updated?.meta?.changes || 0) > 0;
  // A guest purchase is recoverable: the buyer email from the settled Stripe
  // session is stored on the order and keys the entitlement, so signing in
  // later with that email moves the plan onto the account.
  let buyerEmail = String(order.email || verified.email || "").trim().toLowerCase();
  if (buyerEmail && !order.email) {
    try {
      await env.DB.prepare("UPDATE orders SET email = ? WHERE id = ?").bind(buyerEmail, order.id).run();
    } catch { /* order row keeps working without the email */ }
  }
  const ownerKey = order.account_id || buyerEmail || verified.customerId || order.id;
  await env.DB.prepare(
    "INSERT INTO subscriptions (account_id, tier, period, status, provider_subscription_id, provider_customer_id, updated_at_ms) VALUES (?, ?, ?, 'active', ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET tier = excluded.tier, period = excluded.period, status = 'active', provider_subscription_id = excluded.provider_subscription_id, provider_customer_id = excluded.provider_customer_id, updated_at_ms = excluded.updated_at_ms"
  )
    .bind(ownerKey, order.tier, order.period, verified.subscriptionId || null, verified.customerId || null, now)
    .run();
  if (granted) {
    try {
      const pay = paymentEnv(env);
      await recordServerEvent(env, "purchase", "/pricing/", {
        plan: order.tier,
        amount_usd: Number(order.amount_cents || 0) / 100,
        provider: "stripe",
        order_id: await orderDigest("stripe", order.provider_session_id),
        ...(order.tier === "pro" && order.period === "monthly" && Number(order.amount_cents) === 200
          ? { offer: "pro-intro" }
          : {}),
        ...(pay.mode === "test" ? { test: true } : {}),
      });
    } catch (err) {
      console.error("purchase_event_failed", err && err.message);
    }
  }
  return granted;
}

// ---- Shared fulfillment (verified Stripe event, from webhook or broker relay)
// Takes an ALREADY VERIFIED event: no signature or relay-secret check here.
// Returns true only after its DB writes commit; returns false on failure.
export async function fulfillStripeEvent(event, env) {
  if (!event || !event.id || !event.type) return false;
  if (!env.DB) return false;
  const now = Date.now();
  try {
    const seen = await env.DB.prepare("SELECT event_id FROM processed_events WHERE event_id = ?")
      .bind(event.id).first();
    if (seen) return true;
  } catch (err) {
    console.error("webhook_dedupe_read_failed", err && err.message);
    return false;
  }
  const obj = event.data?.object || {};
  const meta = obj.metadata || {};
  // Reject notifications for another project without side effects.
  if (meta.shipsite_project_id && env.SHIPSITE_PROJECT_ID && meta.shipsite_project_id !== env.SHIPSITE_PROJECT_ID) {
    return true;
  }
  const pay = paymentEnv(env);
  try {
    if (
      (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") &&
      obj.payment_status === "paid"
    ) {
      const order = await env.DB.prepare("SELECT * FROM orders WHERE provider_session_id = ?")
        .bind(obj.id).first();
      if (order && order.status !== "paid") {
        await grantOrder(env, order, {
          subscriptionId: obj.subscription || null,
          customerId: obj.customer || null,
          email: obj.customer_details?.email || obj.customer_email || "",
        });
      }
    } else if (event.type === "charge.refunded" && (meta.order_id || meta.shipsite_order_id)) {
      const ref = meta.order_id || meta.shipsite_order_id;
      const refunded = await env.DB.prepare(
        "UPDATE orders SET status = 'refunded', updated_at_ms = ? WHERE id = ? AND status != 'refunded'"
      )
        .bind(now, ref).run();
      if (Number(refunded?.meta?.changes || 0) > 0) {
        let order = null;
        try {
          order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(ref).first();
        } catch { order = null; }
        if (order) {
          const full = !order.amount_cents || Number(obj.amount_refunded || 0) >= Number(order.amount_cents);
          if (full) {
            if (order.provider_subscription_id) {
              await env.DB.prepare(
                "UPDATE subscriptions SET status = 'refunded', updated_at_ms = ? WHERE provider_subscription_id = ?"
              ).bind(now, order.provider_subscription_id).run();
            } else {
              const key = order.account_id || String(order.email || "").trim().toLowerCase();
              if (key) {
                await env.DB.prepare(
                  "UPDATE subscriptions SET status = 'refunded', updated_at_ms = ? WHERE account_id = ?"
                ).bind(now, key).run();
              }
            }
          }
        }
        try {
          await recordServerEvent(env, "refund", "/pricing/", {
            plan: order?.tier || meta.shipsite_tier_id || "",
            amount_usd: Number(obj.amount_refunded || 0) / 100,
            provider: "stripe",
            order_id: await orderDigest("stripe", order?.provider_session_id || obj.id),
            ...(pay.mode === "test" ? { test: true } : {}),
          });
        } catch (err) {
          console.error("refund_event_failed", err && err.message);
        }
      }
    } else if (event.type === "customer.subscription.deleted") {
      await env.DB.prepare("UPDATE subscriptions SET status = 'canceled', updated_at_ms = ? WHERE provider_subscription_id = ?")
        .bind(now, obj.id).run();
    } else if (event.type === "customer.subscription.updated") {
      await env.DB.prepare(
        "UPDATE subscriptions SET status = ?, current_period_end_ms = ?, updated_at_ms = ? WHERE provider_subscription_id = ?"
      )
        .bind(obj.status || "active", obj.current_period_end ? obj.current_period_end * 1000 : null, now, obj.id)
        .run();
    }
    // Mark the Stripe event processed only after its business effect committed.
    await env.DB.prepare(
      "INSERT OR IGNORE INTO processed_events (event_id, type, processed_at_ms) VALUES (?, ?, ?)"
    )
      .bind(event.id, event.type, Date.now()).run();
    return true;
  } catch (err) {
    console.error("fulfill_failed", event.type, err && err.message);
    return false;
  }
}

// ---- Return -----------------------------------------------------------------
export async function handleReturn(request, env) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("session_id") || "";
  const orderId = url.searchParams.get("order") || "";
  const pay = paymentEnv(env);
  const origin = siteOrigin(request, env);
  const pending = new Response(null, {
    status: 303,
    headers: { Location: `${origin}/pricing/?payment=pending`, "Cache-Control": "no-store" },
  });
  if (!sessionId || !pay.secret || !env.DB) return pending;
  const session = await stripe(pay.secret, "GET", `checkout/sessions/${encodeURIComponent(sessionId)}`);
  if (!session.ok || !session.data) return pending;
  const s = session.data;
  const meta = s.metadata || {};
  if (meta.shipsite_project_id && env.SHIPSITE_PROJECT_ID && meta.shipsite_project_id !== env.SHIPSITE_PROJECT_ID) {
    return pending;
  }
  if (orderId && meta.shipsite_order_id && meta.shipsite_order_id !== orderId) return pending;
  let order = null;
  try {
    order = await env.DB.prepare("SELECT * FROM orders WHERE provider_session_id = ?").bind(sessionId).first();
  } catch { order = null; }
  const paid =
    s.payment_status === "paid" || s.payment_status === "no_payment_required" || s.status === "complete";
  if (order && paid && order.status !== "paid") {
    try {
      await grantOrder(env, order, {
        subscriptionId: s.subscription || null,
        customerId: s.customer || null,
        email: s.customer_details?.email || s.customer_email || "",
      });
    } catch (err) {
      console.error("return_grant_failed", err && err.message);
    }
  }
  const tier = order?.tier || meta.shipsite_tier_id || "";
  const target = tier ? `${origin}/?paid=1&plan=${encodeURIComponent(tier)}` : `${origin}/?paid=1`;
  const headers = { Location: target, "Cache-Control": "no-store" };
  if (s.customer) headers["Set-Cookie"] = `ds_customer=${encodeURIComponent(String(s.customer))}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`;
  return new Response(null, { status: 303, headers });
}

// ---- Webhook ----------------------------------------------------------------
export async function handleWebhook(request, env) {
  const pay = paymentEnv(env);
  const raw = await request.text();
  // Direct Stripe delivery is disabled on an unregistered preview. Never use a live secret there.
  const preview = env.SHIPSITE_ENVIRONMENT === "preview";
  const production = env.SHIPSITE_ENVIRONMENT === "production";
  const secret = preview
    ? env.PAYMENT_TEST_WEBHOOK_SECRET || env.STRIPE_TEST_WEBHOOK_SECRET || ""
    : production
      ? pay.webhookSecret || env.STRIPE_WEBHOOK_SECRET || ""
      : "";
  if (!secret) {
    if (preview) return json(403, { ok: false, error: "direct_webhook_disabled" });
    return json(503, { ok: false, error: "webhook_not_configured" });
  }
  const valid = await verifyStripeSignature(request, raw, secret);
  if (!valid) return json(400, { ok: false, error: "invalid_signature" });
  let event = null;
  try { event = JSON.parse(raw); } catch { return json(400, { ok: false, error: "invalid_json" }); }
  if (!event || !event.id || !event.type) return json(400, { ok: false, error: "invalid_event" });
  if (!env.DB) return json(503, { ok: false, error: "store_unavailable" });
  const ok = await fulfillStripeEvent(event, env);
  if (!ok) return json(500, { ok: false, error: "webhook_apply_failed" });
  return json(200, { ok: true, received: true });
}

// ---- Portal -----------------------------------------------------------------
export async function handlePortal(request, env) {
  const pay = paymentEnv(env);
  if (!pay.secret || pay.provider !== "stripe") {
    return htmlPage(503, "Billing portal is not available", "Payments are not connected on this site right now.", "/pricing/");
  }
  let customerId = cookieValue(request, "ds_customer") || new URL(request.url).searchParams.get("customer") || "";
  if (!customerId && env.DB) {
    // Signed-in buyer: find the Stripe customer saved on their subscription row.
    const accountId = (await sessionAccountId(request, env)).id;
    if (accountId) {
      try {
        const row = await env.DB.prepare(
          "SELECT provider_customer_id FROM subscriptions WHERE account_id = ? LIMIT 1"
        ).bind(accountId).first();
        if (row && row.provider_customer_id) customerId = String(row.provider_customer_id);
      } catch { /* optional */ }
    }
  }
  if (!customerId) {
    return htmlPage(
      400,
      "No billing account found",
      "Open this page from the browser you subscribed with, or write to us through the contact form and we will help.",
      "/contact/"
    );
  }
  const origin = siteOrigin(request, env);
  const portal = await stripe(pay.secret, "POST", "billing_portal/sessions", {
    customer: customerId,
    return_url: `${origin}/pricing/`,
  });
  if (!portal.ok || !portal.data?.url) {
    return htmlPage(
      502,
      "Billing portal could not open",
      "The payment provider did not respond. Please try again shortly.",
      "/contact/"
    );
  }
  return new Response(null, { status: 303, headers: { Location: portal.data.url, "Cache-Control": "no-store" } });
}
