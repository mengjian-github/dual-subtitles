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
  insertServerEvent,
} from "./core.mjs";

// ---- Event helpers ----------------------------------------------------------
function tierOf(orderTier) {
  return String(orderTier || "").startsWith("studio") ? "studio" : "pro";
}

async function orderIdDigest(opaque) {
  const value = String(opaque || "");
  if (!value) return "";
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    let bin = "";
    for (const b of new Uint8Array(digest)) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  } catch {
    return "";
  }
}

function funnelParams(url) {
  const take = (key, max) => {
    const v = (url.searchParams.get(key) || "").trim();
    return /^[A-Za-z0-9._-]{1,80}$/.test(v) ? v.slice(0, max) : "";
  };
  const out = {};
  const offer = take("offer", 64);
  const variant = take("variant", 64);
  const moment = take("moment", 64);
  const ref = take("ref", 80);
  if (offer) out.offer = offer;
  if (variant) out.variant = variant;
  if (moment) out.moment = moment;
  if (ref) out.ref = ref;
  return out;
}

async function recordCheckoutError(env, reason, pay, request) {
  if (!env.DB) return;
  const props = { reason };
  if (pay.mode !== "live" || env.SHIPSITE_ENVIRONMENT !== "production") props.test = true;
  if (request.headers.get("x-shipsite-probe") === "1" || request.headers.get("x-shipsite-qa-visit")) {
    props.test = true;
    props.probe = 1;
  }
  await insertServerEvent(env, "checkout_error", props);
}

// ---- Signed-in buyer binding ------------------------------------------------
// The platform auth kit stores sessions as shipsite_sessions(token_hash=sha256(token)).
async function sessionAccountId(request, env) {
  if (!env.DB) return "";
  const token = cookieValue(request, "shipsite_session");
  if (!token || !/^[A-Za-z0-9_-]{16,128}$/.test(token)) return "";
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const row = await env.DB.prepare(
      "SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? LIMIT 1"
    ).bind(hash).first();
    if (!row) return "";
    const raw = row.expires_at;
    let exp = typeof raw === "number" ? raw : Date.parse(String(raw || ""));
    if (typeof raw === "number" && exp < 1e12) exp *= 1000;
    if (!Number.isFinite(exp) || exp <= Date.now()) return "";
    return String(row.user_sub || row.user_email || "");
  } catch {
    return "";
  }
}

// ---- Checkout ---------------------------------------------------------------
export async function handleCheckout(request, env) {
  const url = new URL(request.url);
  const planId = (url.searchParams.get("plan") || "").trim();
  const plan = CHECKOUT_PLANS[planId];
  if (!plan) {
    await recordCheckoutError(env, "invalid_plan", paymentEnv(env), request);
    return json(400, { ok: false, error: "unknown_plan" });
  }
  const pay = paymentEnv(env);
  if (!pay.secret || pay.provider !== "stripe") {
    await recordCheckoutError(env, "not_configured", pay, request);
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
  const returnPath = "/?paid=1";
  const tier = TIERS[plan.tier];
  const isIntro = plan.tier === "pro" && plan.period === "monthly" && plan.introAmountCents;
  const accountId = await sessionAccountId(request, env);
  const funnel = funnelParams(url);
  const meta = {
    shipsite_project_id: env.SHIPSITE_PROJECT_ID || "",
    shipsite_tier_id: planId,
    shipsite_order_id: orderId,
    order_id: orderId,
  };
  if (funnel.offer) meta.shipsite_offer = funnel.offer;
  else if (isIntro) meta.shipsite_offer = "pro-intro";
  const productName = `${tier.name} (${plan.period === "yearly" ? "yearly" : "monthly"}) – Dual Subtitles`;
  const params = {
    mode: "subscription",
    success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}&order=${encodeURIComponent(orderId)}`,
    cancel_url: `${origin}/pricing/`,
    client_reference_id: orderId,
    metadata: meta,
    subscription_data: { metadata: meta },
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
    await recordCheckoutError(env, "provider_error", pay, request);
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
      "INSERT INTO orders (id, account_id, tier, period, amount_cents, currency, mode, status, provider_session_id, return_path, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)"
    )
      .bind(orderId, accountId || null, planId, plan.period, plan.amountCents, "usd", pay.mode, session.data.id, returnPath, now, now)
      .run();
  } catch (err) {
    console.error("order_store_failed", err && err.message);
  }
  const startedProps = {
    plan_id: planId,
    provider: "stripe",
    order_id: await orderIdDigest(session.data.id),
  };
  if (funnel.offer) startedProps.offer_id = funnel.offer;
  if (funnel.variant) startedProps.variant = funnel.variant;
  if (funnel.moment) startedProps.moment = funnel.moment;
  if (funnel.ref) startedProps.ref = funnel.ref;
  if (
    pay.mode !== "live" ||
    env.SHIPSITE_ENVIRONMENT !== "production" ||
    request.headers.get("x-shipsite-probe") === "1" ||
    request.headers.get("x-shipsite-qa-visit")
  ) {
    startedProps.test = true;
  }
  if (request.headers.get("x-shipsite-probe") === "1" || request.headers.get("x-shipsite-qa-visit")) {
    startedProps.probe = 1;
  }
  await insertServerEvent(env, "checkout_started", startedProps);
  return new Response(null, { status: 303, headers: { Location: session.data.url, "Cache-Control": "no-store" } });
}

export async function grantOrder(env, order, verified) {
  const now = Date.now();
  try {
    const res = await env.DB.prepare(
      "UPDATE orders SET status = 'paid', provider_subscription_id = ?, provider_customer_id = ?, updated_at_ms = ? WHERE id = ? AND status != 'paid'"
    )
      .bind(verified.subscriptionId || null, verified.customerId || null, now, order.id)
      .run();
    const ownerKey = order.account_id || verified.customerId || order.email || order.id;
    await env.DB.prepare(
      "INSERT INTO subscriptions (account_id, tier, period, status, provider_subscription_id, provider_customer_id, updated_at_ms) VALUES (?, ?, ?, 'active', ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET tier = excluded.tier, period = excluded.period, status = 'active', provider_subscription_id = excluded.provider_subscription_id, provider_customer_id = excluded.provider_customer_id, updated_at_ms = excluded.updated_at_ms"
    )
      .bind(ownerKey, order.tier, order.period, verified.subscriptionId || null, verified.customerId || null, now)
      .run();
    const changed = typeof res?.meta?.changes === "number" ? res.meta.changes : 0;
    if (changed > 0) {
      const amountUsd =
        typeof verified.amountUsd === "number" && Number.isFinite(verified.amountUsd)
          ? Math.round(verified.amountUsd * 100) / 100
          : typeof order.amount_cents === "number"
            ? order.amount_cents / 100
            : 0;
      const props = {
        plan: tierOf(order.tier),
        amount_usd: amountUsd,
        provider: "stripe",
        order_id: await orderIdDigest(order.provider_session_id || verified.sessionId || ""),
      };
      if (verified.offer) props.offer = verified.offer;
      if (order.mode !== "live") props.test = true;
      await insertServerEvent(env, "purchase", props);
    }
  } catch (err) {
    console.error("grant_failed", err && err.message);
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
    await grantOrder(env, order, {
      subscriptionId: s.subscription || null,
      customerId: s.customer || null,
      sessionId: s.id || sessionId,
      amountUsd: typeof s.amount_total === "number" ? s.amount_total / 100 : undefined,
      offer: meta.shipsite_offer || undefined,
    });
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
  const secret = preview
    ? env.PAYMENT_TEST_WEBHOOK_SECRET || env.STRIPE_TEST_WEBHOOK_SECRET
    : env.SHIPSITE_ENVIRONMENT === "production" ? pay.webhookSecret || env.STRIPE_WEBHOOK_SECRET : undefined;
  if (!secret) {
    if (preview) return json(403, { ok: false, error: "direct_webhook_disabled" });
    return json(503, { ok: false, error: "webhook_not_configured" });
  }
  const valid = await verifyStripeSignature(request, raw, secret);
  if (!valid) return json(400, { ok: false, error: "invalid_signature" });
  let event = null;
  try { event = JSON.parse(raw); } catch { return json(400, { ok: false, error: "invalid_json" }); }
  if (!event || !event.id || !event.type) return json(400, { ok: false, error: "invalid_event" });
  if (!env.DB) return json(200, { ok: true, received: true });
  try {
    const seen = await env.DB.prepare("SELECT event_id FROM processed_events WHERE event_id = ?").bind(event.id).first();
    if (seen) return json(200, { ok: true, duplicate: true });
    await env.DB.prepare("INSERT INTO processed_events (event_id, type, processed_at_ms) VALUES (?, ?, ?)")
      .bind(event.id, event.type, Date.now()).run();
  } catch (err) {
    console.error("webhook_dedupe_failed", err && err.message);
  }
  const obj = event.data?.object || {};
  const projectOk =
    !obj.metadata?.shipsite_project_id ||
    !env.SHIPSITE_PROJECT_ID ||
    obj.metadata.shipsite_project_id === env.SHIPSITE_PROJECT_ID;
  if (!projectOk) return json(200, { ok: true, ignored: "other_project" });
  try {
    if (event.type === "checkout.session.completed") {
      const order = await env.DB.prepare("SELECT * FROM orders WHERE provider_session_id = ?").bind(obj.id).first();
      if (order && order.status !== "paid") {
        await grantOrder(env, order, {
          subscriptionId: obj.subscription || null,
          customerId: obj.customer || null,
          sessionId: obj.id,
          amountUsd: typeof obj.amount_total === "number" ? obj.amount_total / 100 : undefined,
          offer: obj.metadata?.shipsite_offer || undefined,
        });
      }
    } else if (event.type === "charge.refunded" && (obj.metadata?.order_id || obj.metadata?.shipsite_order_id)) {
      const orderId = obj.metadata.order_id || obj.metadata.shipsite_order_id;
      const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(orderId).first();
      await env.DB.prepare("UPDATE orders SET status = 'refunded', updated_at_ms = ? WHERE id = ?")
        .bind(Date.now(), orderId).run();
      if (order) {
        const list =
          Array.isArray(obj.refunds?.data) && obj.refunds.data.length
            ? obj.refunds.data
            : [{ id: obj.id, amount: obj.amount_refunded }];
        for (const r of list) {
          const refundId = r && r.id ? String(r.id) : "";
          if (!refundId) continue;
          const key = `refund:${refundId}`;
          const seenRefund = await env.DB.prepare("SELECT event_id FROM processed_events WHERE event_id = ?").bind(key).first();
          if (seenRefund) continue;
          await env.DB.prepare("INSERT OR IGNORE INTO processed_events (event_id, type, processed_at_ms) VALUES (?, 'refund', ?)")
            .bind(key, Date.now()).run();
          const refundProps = {
            plan: tierOf(order.tier),
            amount_usd:
              typeof r.amount === "number"
                ? r.amount / 100
                : typeof obj.amount_refunded === "number"
                  ? obj.amount_refunded / 100
                  : 0,
            provider: "stripe",
            order_id: await orderIdDigest(order.provider_session_id || ""),
          };
          if (order.mode !== "live") refundProps.test = true;
          await insertServerEvent(env, "refund", refundProps);
        }
      }
    } else if (event.type === "customer.subscription.deleted") {
      await env.DB.prepare("UPDATE subscriptions SET status = 'canceled', updated_at_ms = ? WHERE provider_subscription_id = ?")
        .bind(Date.now(), obj.id).run();
    } else if (event.type === "customer.subscription.updated") {
      await env.DB.prepare(
        "UPDATE subscriptions SET status = ?, current_period_end_ms = ?, updated_at_ms = ? WHERE provider_subscription_id = ?"
      )
        .bind(obj.status || "active", obj.current_period_end ? obj.current_period_end * 1000 : null, Date.now(), obj.id)
        .run();
    }
  } catch (err) {
    console.error("webhook_apply_failed", err && err.message);
    return json(500, { ok: false, error: "webhook_apply_failed" });
  }
  return json(200, { ok: true });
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
    const accountId = await sessionAccountId(request, env);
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
