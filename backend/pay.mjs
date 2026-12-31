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
} from "./core.mjs";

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
  const returnPath = "/?paid=1";
  const tier = TIERS[plan.tier];
  const isIntro = plan.tier === "pro" && plan.period === "monthly" && plan.introAmountCents;
  const accountId = await sessionAccountId(request, env);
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
    cancel_url: `${origin}/pricing/`,
    client_reference_id: orderId,
    metadata: meta,
    subscription_data: { metadata: meta },
    payment_intent_data: { metadata: meta },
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
      "INSERT INTO orders (id, account_id, tier, period, amount_cents, currency, mode, status, provider_session_id, return_path, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)"
    )
      .bind(orderId, accountId || null, planId, plan.period, plan.amountCents, "usd", pay.mode, session.data.id, returnPath, now, now)
      .run();
  } catch (err) {
    console.error("order_store_failed", err && err.message);
  }
  return new Response(null, { status: 303, headers: { Location: session.data.url, "Cache-Control": "no-store" } });
}

export async function grantOrder(env, order, verified) {
  const now = Date.now();
  await env.DB.prepare(
    "UPDATE orders SET status = 'paid', provider_subscription_id = ?, provider_customer_id = ?, updated_at_ms = ? WHERE id = ?"
  )
    .bind(verified.subscriptionId || null, verified.customerId || null, now, order.id)
    .run();
  const ownerKey = order.account_id || verified.customerId || order.email || order.id;
  await env.DB.prepare(
    "INSERT INTO subscriptions (account_id, tier, period, status, provider_subscription_id, provider_customer_id, updated_at_ms) VALUES (?, ?, ?, 'active', ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET tier = excluded.tier, period = excluded.period, status = 'active', provider_subscription_id = excluded.provider_subscription_id, provider_customer_id = excluded.provider_customer_id, updated_at_ms = excluded.updated_at_ms"
  )
    .bind(ownerKey, order.tier, order.period, verified.subscriptionId || null, verified.customerId || null, now)
    .run();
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
      await grantOrder(env, order, { subscriptionId: s.subscription || null, customerId: s.customer || null });
    } catch (err) {
      console.error("grant_failed", err && err.message);
    }
  }
  const tier = order?.tier || meta.shipsite_tier_id || "";
  const target = tier ? `${origin}/?paid=1&plan=${encodeURIComponent(tier)}` : `${origin}/?paid=1`;
  const headers = { Location: target, "Cache-Control": "no-store" };
  if (s.customer) headers["Set-Cookie"] = `ds_customer=${encodeURIComponent(String(s.customer))}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`;
  return new Response(null, { status: 303, headers });
}

// ---- Shared fulfillment -----------------------------------------------------
// Takes an ALREADY VERIFIED Stripe event (direct signature check or the relay
// gateway). Never verifies signatures here. Returns {received:true,...} only
// after the DB writes commit; returns false or throws on failure.
const PAID_CHECKOUT_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
]);

export async function fulfillStripeEvent(event, env) {
  if (!event || typeof event !== "object" || typeof event.id !== "string" || !event.id) return false;
  if (typeof event.type !== "string" || !event.type) return false;
  if (!env.DB) return false;
  const obj = event.data?.object || {};
  const meta = obj.metadata || {};
  const projectId = env.SHIPSITE_PROJECT_ID || "";
  // Reject conflicting project metadata; acknowledge unrelated notifications.
  if (projectId && meta.shipsite_project_id && String(meta.shipsite_project_id) !== projectId) {
    return { received: true, ignored: "other_project" };
  }
  const seen = await env.DB.prepare("SELECT event_id FROM processed_events WHERE event_id = ?").bind(event.id).first();
  if (seen) return { received: true, duplicate: true };
  const now = Date.now();

  if (PAID_CHECKOUT_EVENTS.has(event.type)) {
    if (obj.payment_status !== "paid") {
      // Unpaid checkout stays pending: record the event, grant nothing.
      await env.DB.prepare("INSERT OR IGNORE INTO processed_events (event_id, type, processed_at_ms) VALUES (?, ?, ?)")
        .bind(event.id, event.type, now).run();
      return { received: true, pending: true };
    }
    let order = null;
    if (obj.id) order = await env.DB.prepare("SELECT * FROM orders WHERE provider_session_id = ?").bind(obj.id).first();
    const metaOrderId = meta.order_id || meta.shipsite_order_id;
    if (!order && metaOrderId) {
      order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(metaOrderId).first();
    }
    if (order) {
      if (metaOrderId && String(metaOrderId) !== order.id) return false;
      if (meta.shipsite_tier_id && String(meta.shipsite_tier_id) !== String(order.tier)) return false;
      if (obj.currency && order.currency && String(obj.currency).toLowerCase() !== String(order.currency).toLowerCase()) return false;
      if (typeof event.livemode === "boolean") {
        const orderLive = order.mode === "live";
        if (event.livemode !== orderLive) return false;
      }
      // Dedupe by business effect: a paid order is never granted twice.
      if (order.status !== "paid") {
        await grantOrder(env, order, { subscriptionId: obj.subscription || null, customerId: obj.customer || null });
      }
    }
  } else if (event.type === "charge.refunded") {
    const orderId = meta.order_id || meta.shipsite_order_id || "";
    if (!orderId) return { received: true, ignored: "unrelated" };
    if (meta.shipsite_tier_id && orderId) {
      // No-op: refunds are matched by order only.
    }
    const refundId = obj.refunds?.data?.[0]?.id || obj.refund_id || "";
    if (refundId) {
      const seenRefund = await env.DB.prepare("SELECT event_id FROM processed_events WHERE event_id = ?")
        .bind(`refund:${refundId}`).first();
      if (seenRefund) return { received: true, duplicate: true };
    }
    await env.DB.prepare("UPDATE orders SET status = 'refunded', updated_at_ms = ? WHERE id = ?")
      .bind(now, orderId).run();
    await env.DB.prepare(
      "UPDATE subscriptions SET status = 'refunded', updated_at_ms = ? WHERE provider_subscription_id = ? OR account_id = (SELECT account_id FROM orders WHERE id = ? AND account_id IS NOT NULL)"
    ).bind(now, obj.payment_intent || "", orderId).run();
    if (refundId) {
      await env.DB.prepare("INSERT OR IGNORE INTO processed_events (event_id, type, processed_at_ms) VALUES (?, ?, ?)")
        .bind(`refund:${refundId}`, event.type, now).run();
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
  } else {
    return { received: true, ignored: "unhandled_event" };
  }

  await env.DB.prepare("INSERT OR IGNORE INTO processed_events (event_id, type, processed_at_ms) VALUES (?, ?, ?)")
    .bind(event.id, event.type, now).run();
  return { received: true };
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
  if (!env.DB) return json(503, { ok: false, error: "webhook_storage_unavailable" });
  let outcome = null;
  try {
    outcome = await fulfillStripeEvent(event, env);
  } catch (err) {
    console.error("webhook_apply_failed", err && err.message);
    return json(500, { ok: false, error: "webhook_apply_failed" });
  }
  if (!outcome) return json(500, { ok: false, error: "webhook_fulfillment_failed" });
  return json(200, { ok: true, ...outcome });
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
