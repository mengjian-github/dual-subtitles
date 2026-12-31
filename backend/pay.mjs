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

// ---- Signed-in buyer binding ------------------------------------------------
// The platform auth kit stores sessions as shipsite_sessions(token_hash=sha256(token)).
async function sessionIdentity(request, env) {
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
      email: String(row.user_email || "").trim().toLowerCase(),
    };
  } catch {
    return { id: "", email: "" };
  }
}

async function sessionAccountId(request, env) {
  return (await sessionIdentity(request, env)).id;
}

// A guest purchase is kept on the checkout's customer email. Signing in with that
// email (Google-verified) moves the plan onto the account.
export async function claimEmailPlan(env, accountId, email) {
  if (!env.DB || !accountId || !email) return 0;
  try {
    const moved = await env.DB.prepare(
      "UPDATE subscriptions SET account_id = ?, updated_at_ms = ? WHERE lower(account_id) = ? AND account_id != ?"
    )
      .bind(accountId, Date.now(), email, accountId)
      .run();
    return Number(moved?.meta?.changes || 0);
  } catch (err) {
    console.error("claim_email_plan_failed", err && err.message);
    return 0;
  }
}

// The intro offer is for a first-time customer only. Apply it only when this
// project has no earlier paid order for the buyer and the Stripe customer
// (when known) has never been billed.
async function isFirstTimeBuyer(request, env, pay, accountId, email) {
  if (env.DB) {
    try {
      if (accountId) {
        const row = await env.DB.prepare(
          "SELECT id FROM orders WHERE account_id = ? AND status IN ('paid', 'refunded') LIMIT 1"
        ).bind(accountId).first();
        if (row) return false;
      }
      if (email) {
        const row = await env.DB.prepare(
          "SELECT id FROM orders WHERE lower(email) = lower(?) AND status IN ('paid', 'refunded') LIMIT 1"
        ).bind(email).first();
        if (row) return false;
      }
    } catch { /* fall through to the provider check */ }
  }
  const customerId = cookieValue(request, "ds_customer");
  if (customerId && pay.secret) {
    try {
      const subs = await stripe(pay.secret, "GET", `subscriptions?customer=${encodeURIComponent(customerId)}&status=all&limit=1`);
      if (subs.ok && (subs.data?.data || []).length > 0) return false;
      const invoices = await stripe(pay.secret, "GET", `invoices?customer=${encodeURIComponent(customerId)}&status=paid&limit=1`);
      if (invoices.ok && (invoices.data?.data || []).length > 0) return false;
    } catch { /* unknown history keeps the first-purchase default */ }
  }
  return true;
}

// The intro offer is a one-time coupon, and Stripe enforces "first purchase
// only" through a promotion code restriction so a returning buyer cannot
// redeem it again. Falls back to the coupon alone (still gated by
// isFirstTimeBuyer) when the account cannot make promotion codes.
async function introDiscount(pay, couponId) {
  try {
    const list = await stripe(
      pay.secret,
      "GET",
      `promotion_codes?coupon=${encodeURIComponent(couponId)}&limit=100`
    );
    const found = (list.ok ? list.data?.data || [] : []).find(
      (p) => p && p.active !== false && p.restrictions?.first_time_transaction === true
    );
    if (found?.id) return { promotion_code: found.id };
    const created = await stripe(pay.secret, "POST", "promotion_codes", {
      coupon: couponId,
      restrictions: { first_time_transaction: true },
    });
    if (created.ok && created.data?.id) return { promotion_code: created.data.id };
  } catch { /* fall back to the coupon alone */ }
  return { coupon: couponId };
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
  const identity = await sessionIdentity(request, env);
  const accountId = identity.id;
  const introEligible = isIntro ? await isFirstTimeBuyer(request, env, pay, accountId, identity.email) : false;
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
  if (introEligible) {
    // First-month $2: a one-time coupon for first-time buyers only.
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
    params.discounts = [await introDiscount(pay, couponId)];
  }
  let session = await stripe(pay.secret, "POST", "checkout/sessions", params);
  if (!session.ok || !session.data?.id || !session.data?.url) {
    const stripeError = session.data?.error || {};
    console.error(
      "checkout_create_failed",
      session.status,
      stripeError.code || "",
      stripeError.param || "",
      stripeError.message || ""
    );
    // An intro buyer must never be silently charged full price for an
    // advertised $2 offer, so the one retry keeps the discount: for the intro
    // plan, a coupon/discount rejection gets one fresh coupon (same terms, new
    // id) and one more attempt. If the coupon error persists the 502 page is
    // returned; there is no fall back to the full price.
    const failureText = `${stripeError.code || ""} ${stripeError.param || ""} ${stripeError.message || ""}`.toLowerCase();
    if (params.discounts && /(coupon|discount|promotion)/.test(failureText)) {
      const retryCouponId = `ds-pro-intro-${pay.mode}-${Date.now().toString(36)}`;
      const freshCoupon = await stripe(pay.secret, "POST", "coupons", {
        id: retryCouponId,
        amount_off: 700,
        currency: "usd",
        duration: "once",
        name: "Pro first month $2",
        metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID || "", shipsite_tier_id: "pro-intro" },
      });
      if (freshCoupon.ok) {
        session = await stripe(pay.secret, "POST", "checkout/sessions", {
          ...params,
          discounts: [await introDiscount(pay, retryCouponId)],
        });
        if (!session.ok) {
          const retryError = session.data?.error || {};
          console.error(
            "checkout_create_retry_failed",
            session.status,
            retryError.code || "",
            retryError.param || "",
            retryError.message || ""
          );
        }
      } else {
        const couponError = freshCoupon.data?.error || {};
        console.error(
          "checkout_coupon_retry_failed",
          freshCoupon.status,
          couponError.code || "",
          couponError.param || "",
          couponError.message || ""
        );
      }
    }
  }
  if (!session.ok || !session.data?.id || !session.data?.url) {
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

export async function grantOrder(env, order, verified) {
  const now = Date.now();
  {
    const email = String(verified.email || order.email || "").trim().toLowerCase();
    const updated = await env.DB.prepare(
      "UPDATE orders SET status = 'paid', provider_subscription_id = ?, provider_customer_id = ?, email = COALESCE(email, ?), updated_at_ms = ? WHERE id = ? AND status != 'paid'"
    )
      .bind(verified.subscriptionId || null, verified.customerId || null, email || null, now, order.id)
      .run();
    const granted = Number(updated?.meta?.changes || 0) > 0;
    // Guest purchases stay keyed on the checkout's customer email so the buyer can
    // recover the plan by signing in with that email on any device.
    const ownerKey = order.account_id || email || verified.customerId || order.id;
    await env.DB.prepare(
      "INSERT INTO subscriptions (account_id, tier, period, status, provider_subscription_id, provider_customer_id, updated_at_ms) VALUES (?, ?, ?, 'active', ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET tier = excluded.tier, period = excluded.period, status = 'active', provider_subscription_id = excluded.provider_subscription_id, provider_customer_id = excluded.provider_customer_id, updated_at_ms = excluded.updated_at_ms"
    )
      .bind(ownerKey, order.tier, order.period, verified.subscriptionId || null, verified.customerId || null, now)
      .run();
    if (granted) {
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
    }
    return granted;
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
      email: s.customer_details?.email || s.customer_email || null,
    });
  }
  const tier = order?.tier || meta.shipsite_tier_id || "";
  const target = tier ? `${origin}/?paid=1&plan=${encodeURIComponent(tier)}` : `${origin}/?paid=1`;
  const headers = { Location: target, "Cache-Control": "no-store" };
  if (s.customer) headers["Set-Cookie"] = `ds_customer=${encodeURIComponent(String(s.customer))}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`;
  return new Response(null, { status: 303, headers });
}

// ---- Webhook ----------------------------------------------------------------
function isBrowserNavigation(request) {
  const mode = (request.headers.get("sec-fetch-mode") || "").toLowerCase();
  const accept = (request.headers.get("accept") || "").toLowerCase();
  const xrw = (request.headers.get("x-requested-with") || "").toLowerCase();
  if (xrw === "fetch") return false;
  if (mode === "navigate" || mode === "nested-navigate") return true;
  return accept.includes("text/html") && mode !== "cors" && mode !== "same-origin";
}

// Locate this project's saved order behind a refund event. Refund and charge
// objects often carry no order metadata (subscription charges inherit none),
// so resolve through metadata, then invoice, subscription or customer.
async function resolveRefundOrder(env, obj, type) {
  const lookupByRef = async (ref) => {
    if (!ref) return null;
    try {
      return await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(ref).first();
    } catch { return null; }
  };
  let order = await lookupByRef(obj?.metadata?.order_id || obj?.metadata?.shipsite_order_id || "");
  if (order) return order;
  const pay = paymentEnv(env);
  let charge = obj;
  if (type !== "charge.refunded" && pay.secret) {
    const chargeId = typeof obj.charge === "string" ? obj.charge : obj.charge?.id || "";
    if (chargeId) {
      const res = await stripe(pay.secret, "GET", `charges/${encodeURIComponent(chargeId)}`);
      if (res.ok && res.data) charge = res.data;
    }
  }
  order = await lookupByRef(charge?.metadata?.order_id || charge?.metadata?.shipsite_order_id || "");
  if (order) return order;
  const invoiceId = typeof charge?.invoice === "string" ? charge.invoice : charge?.invoice?.id || "";
  let subscriptionId = "";
  if (invoiceId && pay.secret) {
    const inv = await stripe(pay.secret, "GET", `invoices/${encodeURIComponent(invoiceId)}`);
    if (inv.ok && inv.data) {
      const invMeta = inv.data.subscription_details?.metadata || inv.data.metadata || {};
      order = await lookupByRef(invMeta.order_id || invMeta.shipsite_order_id || "");
      if (order) return order;
      subscriptionId = typeof inv.data.subscription === "string" ? inv.data.subscription : inv.data.subscription?.id || "";
    }
  }
  if (subscriptionId) {
    try {
      order = await env.DB.prepare(
        "SELECT * FROM orders WHERE provider_subscription_id = ? ORDER BY created_at_ms DESC LIMIT 1"
      ).bind(subscriptionId).first();
    } catch { order = null; }
    if (order) return order;
  }
  const customerId = typeof charge?.customer === "string" ? charge.customer : charge?.customer?.id || "";
  if (customerId) {
    try {
      order = await env.DB.prepare(
        "SELECT * FROM orders WHERE provider_customer_id = ? AND status = 'paid' ORDER BY created_at_ms DESC LIMIT 1"
      ).bind(customerId).first();
    } catch { order = null; }
  }
  return order || null;
}

// Stripe subscription statuses collapse onto the states the plan reads: an
// active plan, a payment problem, or an ended plan.
function normalizeSubscriptionStatus(status) {
  const s = String(status || "").toLowerCase();
  if (s === "active" || s === "trialing") return "active";
  if (s === "canceled" || s === "incomplete_expired") return "canceled";
  if (s === "past_due" || s === "unpaid" || s === "paused" || s === "incomplete") return "past_due";
  return s || "active";
}

// Map a Stripe price back to this site's approved tier and period so a plan
// change moves the buyer to the tier they now pay for.
function planFromStripePrice(price) {
  if (!price || typeof price !== "object") return null;
  const amount = Number(price.unit_amount || 0);
  const interval = String(price.recurring?.interval || "");
  const period = interval === "year" ? "yearly" : interval === "month" ? "monthly" : "";
  if (!amount || !period) return null;
  for (const [id, p] of Object.entries(CHECKOUT_PLANS)) {
    if (id === "free" || !p || !p.tier || p.tier === "free") continue;
    if (p.amountCents === amount && p.period === period) return { tier: p.tier, period: p.period };
  }
  return null;
}

// Apply an ALREADY VERIFIED Stripe event. Signature checks live in the callers:
// /api/pay/webhook verifies STRIPE_WEBHOOK_SECRET first, and /api/pay/relay is
// verified by the platform relay module before calling this. Dedupe is shared
// by both paths (processed_events by event id, and business effects keyed by
// order/subscription). Returns { received: true } only after every write commits;
// throws on failure.
export async function fulfillStripeEvent(event, env) {
  if (!event || typeof event !== "object" || !event.id || !event.type) return false;
  if (!env.DB) throw new Error("db_missing");
  const type = event.type;
  const obj = event.data?.object || {};
  const projectOk =
    !obj.metadata?.shipsite_project_id ||
    !env.SHIPSITE_PROJECT_ID ||
    obj.metadata.shipsite_project_id === env.SHIPSITE_PROJECT_ID;
  if (!projectOk) return { received: true, ignored: "other_project" };

  // Settled checkout sessions only: an unpaid session stays pending.
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    if (obj.payment_status !== "paid") return { received: true, pending: true };
  }

  // Stripe event id dedupe shared by direct webhook and relay delivery.
  const seen = await env.DB.prepare("SELECT event_id FROM processed_events WHERE event_id = ?").bind(event.id).first();
  if (seen) return { received: true, duplicate: true };

  try {
    if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
      const order = await env.DB.prepare("SELECT * FROM orders WHERE provider_session_id = ?").bind(obj.id).first();
      const metaOrderId = obj.metadata?.shipsite_order_id || obj.metadata?.order_id || "";
      const metaTier = obj.metadata?.shipsite_tier_id || "";
      const currencyOk = !obj.currency || obj.currency === "usd";
      const orderOk = order && (!metaOrderId || metaOrderId === order.id) &&
        (!metaTier || metaTier === order.tier) && currencyOk;
      if (orderOk && order.status !== "paid") {
        await grantOrder(env, order, {
          subscriptionId: obj.subscription || null,
          customerId: obj.customer || null,
          email: obj.customer_details?.email || obj.customer_email || null,
        });
      }
    } else if (type === "charge.refunded" || type === "refund.created" || type === "refund.updated") {
      const refundId = type === "charge.refunded" ? "" : String(obj.id || "");
      const refundSettled = type === "charge.refunded" || obj.status === "succeeded";
      if (refundSettled) {
        let refundSeen = false;
        if (refundId) {
          const seen = await env.DB.prepare("SELECT event_id FROM processed_events WHERE event_id = ?")
            .bind(`refund:${refundId}`).first();
          refundSeen = Boolean(seen);
        }
        if (!refundSeen) {
          const order = await resolveRefundOrder(env, obj, type);
          if (order) {
            const now = Date.now();
            const refunded = await env.DB.prepare(
              "UPDATE orders SET status = 'refunded', updated_at_ms = ? WHERE id = ? AND status != 'refunded'"
            )
              .bind(now, order.id).run();
            if (Number(refunded?.meta?.changes || 0) > 0) {
              // A refund revokes the entitlement that purchase granted, so the
              // account's plan and the tool quota stay in agreement.
              if (order.provider_subscription_id) {
                await env.DB.prepare(
                  "UPDATE subscriptions SET status = 'canceled', updated_at_ms = ? WHERE provider_subscription_id = ?"
                ).bind(now, order.provider_subscription_id).run();
              }
              const keys = [order.account_id, order.email].filter((k) => typeof k === "string" && k.trim());
              for (const key of keys) {
                await env.DB.prepare(
                  "UPDATE subscriptions SET status = 'canceled', updated_at_ms = ? WHERE lower(account_id) = lower(?)"
                ).bind(now, key).run();
              }
              const pay = paymentEnv(env);
              await recordServerEvent(env, "refund", "/pricing/", {
                plan: order.tier || obj.metadata?.shipsite_tier_id || "",
                amount_usd: (type === "charge.refunded" ? Number(obj.amount_refunded || 0) : Number(obj.amount || 0)) / 100,
                provider: "stripe",
                order_id: await orderDigest("stripe", order.provider_session_id || obj.id),
                ...(pay.mode === "test" ? { test: true } : {}),
              });
            }
          }
          if (refundId) {
            await env.DB.prepare(
              "INSERT OR IGNORE INTO processed_events (event_id, type, processed_at_ms) VALUES (?, ?, ?)"
            ).bind(`refund:${refundId}`, "refund_marker", Date.now()).run();
          }
        }
      }
    } else if (type === "customer.subscription.deleted") {
      await env.DB.prepare("UPDATE subscriptions SET status = 'canceled', updated_at_ms = ? WHERE provider_subscription_id = ?")
        .bind(Date.now(), obj.id).run();
    } else if (type === "customer.subscription.created" || type === "customer.subscription.updated") {
      const now = Date.now();
      const status = normalizeSubscriptionStatus(obj.status);
      await env.DB.prepare(
        "UPDATE subscriptions SET status = ?, current_period_end_ms = ?, updated_at_ms = ? WHERE provider_subscription_id = ?"
      )
        .bind(status, obj.current_period_end ? obj.current_period_end * 1000 : null, now, obj.id)
        .run();
      const nextPlan = planFromStripePrice(obj.items?.data?.[0]?.price);
      if (nextPlan && status === "active") {
        await env.DB.prepare(
          "UPDATE subscriptions SET tier = ?, period = ?, updated_at_ms = ? WHERE provider_subscription_id = ?"
        )
          .bind(nextPlan.tier, nextPlan.period, now, obj.id)
          .run();
      }
    } else if (type === "invoice.paid") {
      // A renewal keeps the subscription active and advances its paid period;
      // the first purchase is granted by checkout.session.completed instead.
      if (obj.billing_reason === "subscription_cycle" && obj.subscription) {
        const subId = typeof obj.subscription === "string" ? obj.subscription : obj.subscription.id;
        const periodEnd = obj.lines?.data?.[0]?.period?.end || null;
        await env.DB.prepare(
          "UPDATE subscriptions SET status = 'active', current_period_end_ms = COALESCE(?, current_period_end_ms), updated_at_ms = ? WHERE provider_subscription_id = ?"
        ).bind(periodEnd ? periodEnd * 1000 : null, Date.now(), subId).run();
      }
    }
    await env.DB.prepare(
      "INSERT OR IGNORE INTO processed_events (event_id, type, processed_at_ms) VALUES (?, ?, ?)"
    ).bind(event.id, type, Date.now()).run();
    return { received: true };
  } catch (err) {
    console.error("webhook_apply_failed", err && err.message);
    throw err;
  }
}

export async function handleWebhook(request, env) {
  const pay = paymentEnv(env);
  const raw = await request.text();
  // Direct Stripe delivery is disabled on an unregistered preview without grants,
  // and test and live webhook secrets never cross environments.
  const preview = env.SHIPSITE_ENVIRONMENT === "preview";
  const production = env.SHIPSITE_ENVIRONMENT === "production";
  const secret = preview
    ? env.PAYMENT_TEST_WEBHOOK_SECRET || env.STRIPE_TEST_WEBHOOK_SECRET
    : production ? pay.webhookSecret || env.STRIPE_WEBHOOK_SECRET : undefined;
  if (!secret) {
    if (preview) return json(403, { ok: false, error: "direct_webhook_disabled" });
    return json(503, { ok: false, error: "webhook_not_configured" });
  }
  const valid = await verifyStripeSignature(request, raw, secret);
  if (!valid) return json(400, { ok: false, error: "invalid_signature" });
  let event = null;
  try { event = JSON.parse(raw); } catch { return json(400, { ok: false, error: "invalid_json" }); }
  if (!event || !event.id || !event.type) return json(400, { ok: false, error: "invalid_event" });
  // Separate test and live delivery: production accepts only live events, and
  // any non-production environment accepts only test events.
  if (production && event.livemode !== true) return json(400, { ok: false, error: "livemode_required" });
  if (!production && event.livemode === true) return json(400, { ok: false, error: "test_mode_required" });
  if (!env.DB) return json(503, { ok: false, error: "webhook_db_missing" });
  try {
    const result = await fulfillStripeEvent(event, env);
    if (!result || result.received !== true) {
      return json(500, { ok: false, error: "webhook_apply_failed" });
    }
    return json(200, { ok: true, ...result });
  } catch {
    return json(500, { ok: false, error: "webhook_apply_failed" });
  }
}

// ---- Portal -----------------------------------------------------------------
export async function handlePortal(request, env) {
  const pay = paymentEnv(env);
  const browserNav = isBrowserNavigation(request);
  if (!pay.secret || pay.provider !== "stripe") {
    if (browserNav) {
      return htmlPage(200, "Billing portal is not available", "Payments are not connected on this site right now.", "/pricing/");
    }
    return json(503, { ok: false, error: "billing_portal_unavailable" });
  }
  let customerId = cookieValue(request, "ds_customer") || new URL(request.url).searchParams.get("customer") || "";
  if (!customerId && env.DB) {
    // Signed-in buyer: find the Stripe customer saved on their subscription row.
    // A guest plan kept on their verified email moves to the account first.
    const identity = await sessionIdentity(request, env);
    const accountId = identity.id;
    if (accountId) {
      await claimEmailPlan(env, accountId, identity.email);
      try {
        const row = await env.DB.prepare(
          "SELECT provider_customer_id FROM subscriptions WHERE account_id = ? LIMIT 1"
        ).bind(accountId).first();
        if (row && row.provider_customer_id) customerId = String(row.provider_customer_id);
      } catch { /* optional */ }
    }
  }
  if (!customerId) {
    if (browserNav) {
      return htmlPage(
        200,
        "No billing account found",
        "Open this page from the browser you subscribed with, or write to us through the contact form and we will help.",
        "/contact/"
      );
    }
    return json(400, { ok: false, error: "no_billing_account" });
  }
  const origin = siteOrigin(request, env);
  const portal = await stripe(pay.secret, "POST", "billing_portal/sessions", {
    customer: customerId,
    return_url: `${origin}/pricing/`,
  });
  if (!portal.ok || !portal.data?.url) {
    if (browserNav) {
      return htmlPage(
        200,
        "Billing portal could not open",
        "The payment provider did not respond. Please try again shortly.",
        "/contact/"
      );
    }
    return json(502, { ok: false, error: "billing_portal_failed" });
  }
  return new Response(null, { status: 303, headers: { Location: portal.data.url, "Cache-Control": "no-store" } });
}

// Recover a guest purchase: sign in with the email used at checkout and the plan
// kept on that email moves to the account.
export async function handleRestore(request, env) {
  const origin = siteOrigin(request, env);
  const identity = await sessionIdentity(request, env);
  if (!identity.id) {
    const start = `${origin}/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/restore")}`;
    return new Response(null, { status: 303, headers: { Location: start, "Cache-Control": "no-store" } });
  }
  const claimed = await claimEmailPlan(env, identity.id, identity.email);
  const target = claimed ? "/pricing/?restored=1" : "/pricing/?restore=none";
  return new Response(null, { status: 303, headers: { Location: origin + target, "Cache-Control": "no-store" } });
}
