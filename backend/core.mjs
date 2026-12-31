// Dual Subtitles: shared API helpers, pricing contract, contact, analytics events.
const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

export function json(status, body, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...(extra || {}) },
  });
}

export function htmlPage(status, title, message, backHref = "/") {
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Dual Subtitles</title><style>body{margin:0;background:#17100F;color:#fff;font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}main{max-width:32rem}h1{font-size:1.6rem;margin:0 0 12px}p{line-height:1.6;color:#e9dfe2}a{color:#FFC53D}</style></head><body><main><h1>${title}</h1><p>${message}</p><p><a href="${backHref}">Back to Dual Subtitles</a></p></main></body></html>`;
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// ---- Pricing contract -------------------------------------------------------
export const TIERS = {
  free: {
    id: "free",
    name: "Free",
    priceMonthlyUsd: 0,
    priceYearlyUsd: 0,
    limits: { cloudTranslatedFilesPerMonth: 0, cuesPerFile: 300, filesPerBatch: 1, presets: 5 },
    entitlements: [
      "Merge two SRT or VTT files into bilingual subtitles",
      "Preview on your own video",
      "Translate on your device",
      "One file per run, no sign-in",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthlyUsd: 9,
    priceYearlyUsd: 90,
    introMonthlyUsd: 2,
    providerPriceIdMonthly: "pro",
    providerPriceIdYearly: "pro-annual",
    limits: { cloudTranslatedFilesPerMonth: 80, cuesPerFile: 300, filesPerBatch: 20, presets: 25 },
    entitlements: [
      "80 cloud-translated subtitle files a month",
      "Up to 300 cues per file",
      "ASS export and batch processing",
      "Same editor, preview and export as Free",
    ],
  },
  studio: {
    id: "studio",
    name: "Studio",
    priceMonthlyUsd: 19,
    priceYearlyUsd: 190,
    providerPriceIdMonthly: "studio",
    providerPriceIdYearly: "studio-annual",
    limits: { cloudTranslatedFilesPerMonth: 250, cuesPerFile: 300, filesPerBatch: 60, presets: 200 },
    entitlements: [
      "250 cloud-translated subtitle files a month",
      "Up to 300 cues per file",
      "ASS export and batch processing",
      "For a channel, course or season",
    ],
  },
};

// Map checkout plan ids (from /api/pay/checkout?plan=) to tier + period.
export const CHECKOUT_PLANS = {
  pro: { tier: "pro", period: "monthly", amountCents: 900, introAmountCents: 200 },
  "pro-annual": { tier: "pro", period: "yearly", amountCents: 9000 },
  studio: { tier: "studio", period: "monthly", amountCents: 1900 },
  "studio-annual": { tier: "studio", period: "yearly", amountCents: 19000 },
};

export const OFFERS = {
  "pro-intro": {
    id: "pro-intro",
    tierId: "pro",
    plan: "pro",
    period: "monthly",
    amountUsd: 2,
    thenUsd: 9,
    terms: "First month $2, then $9/month. Cancel anytime.",
  },
  pro: { id: "pro", tierId: "pro", plan: "pro", period: "monthly", amountUsd: 9, terms: "$9/month. Cancel anytime." },
  "pro-annual": {
    id: "pro-annual",
    tierId: "pro-annual",
    plan: "pro-annual",
    period: "yearly",
    amountUsd: 90,
    terms: "Billed $90 yearly ($7.50/month). Cancel anytime.",
  },
  studio: {
    id: "studio",
    tierId: "studio",
    plan: "studio",
    period: "monthly",
    amountUsd: 19,
    terms: "$19/month. Cancel anytime.",
  },
  "studio-annual": {
    id: "studio-annual",
    tierId: "studio-annual",
    plan: "studio-annual",
    period: "yearly",
    amountUsd: 190,
    terms: "Billed $190 yearly ($15.83/month). Cancel anytime.",
  },
};

// ---- Payment env helpers ----------------------------------------------------
export function paymentEnv(env) {
  const production = env.SHIPSITE_ENVIRONMENT === "production";
  const provider = String(env.PAYMENT_PROVIDER || "stripe").toLowerCase();
  // Test and live credentials stay in their own environment: preview accepts
  // only a test key, production accepts only a live key, and webhook secrets
  // never cross over.
  const liveSecret = env.PAYMENT_SECRET_KEY || env.PAYMENT_LIVE_SECRET_KEY || "";
  const testSecret = env.PAYMENT_TEST_SECRET_KEY || "";
  const secret = production
    ? /^(sk|rk)_live_/.test(String(liveSecret)) ? liveSecret : ""
    : /^(sk|rk)_test_/.test(String(testSecret)) ? testSecret : "";
  const liveWebhook = env.PAYMENT_WEBHOOK_SECRET || env.PAYMENT_LIVE_WEBHOOK_SECRET || "";
  const testWebhook = env.PAYMENT_TEST_WEBHOOK_SECRET || "";
  const webhookSecret = production ? liveWebhook : testWebhook;
  const mode = /^(sk|rk)_live_/.test(String(secret)) ? "live" : secret ? "test" : "setup";
  return { production, provider, secret, webhookSecret, mode };
}

function stripeForm(params) {
  const sp = new URLSearchParams();
  const add = (key, value) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) value.forEach((v, i) => add(`${key}[${i}]`, v));
    else if (typeof value === "object") Object.entries(value).forEach(([k, v]) => add(`${key}[${k}]`, v));
    else sp.append(key, String(value));
  };
  Object.entries(params).forEach(([k, v]) => add(k, v));
  return sp;
}

export async function stripe(secret, method, path, params) {
  const init = {
    method,
    headers: { Authorization: `Bearer ${secret}` },
  };
  if (method === "POST") {
    init.headers["Content-Type"] = "application/x-www-form-urlencoded";
    init.body = stripeForm(params || {}).toString();
  }
  const res = await fetch(`https://api.stripe.com/v1/${path}`, init);
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = null; }
  return { ok: res.ok, status: res.status, data };
}

async function hmacHex(secret, payload) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

export async function verifyStripeSignature(request, rawBody, secret) {
  const header = request.headers.get("Stripe-Signature") || "";
  const parts = Object.fromEntries(
    header
      .split(",")
      .map((p) => {
        const i = p.indexOf("=");
        return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
      })
      .filter(([k]) => k)
  );
  if (!parts.t || !parts.v1) return false;
  const expected = await hmacHex(secret, `${parts.t}.${rawBody}`);
  return safeEqual(expected, parts.v1);
}

export function newId(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return prefix + Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function siteOrigin(request, env) {
  const configured = env.NEXT_PUBLIC_SITE_URL || "";
  if (configured) return configured.replace(/\/$/, "");
  return new URL(request.url).origin;
}

export function cookieValue(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}

export async function readJson(request) {
  try { return await request.json(); } catch { return null; }
}

// ---- Contact ----------------------------------------------------------------
export async function handleContact(request, env) {
  const body = await readJson(request);
  if (!body || typeof body !== "object") return json(400, { ok: false, error: "invalid_body" });
  const email = String(body.email || "").trim();
  const message = String(body.message || "").trim();
  const topic = String(body.topic || "").trim().slice(0, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { ok: false, error: "invalid_email" });
  if (message.length < 2) return json(400, { ok: false, error: "empty_message" });
  if (message.length > 8000) return json(413, { ok: false, error: "message_too_long" });
  if (!env.DB) return json(503, { ok: false, error: "storage_unavailable" });
  const id = newId("msg_");
  const now = Date.now();
  const path = new URL(request.url).pathname;
  const payload = JSON.stringify({ email, topic, message });
  try {
    try {
      await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
        .bind(id, path, payload, now).run();
    } catch {
      await env.DB.prepare("INSERT INTO contact_messages (id, email, topic, message, created_at_ms) VALUES (?, ?, ?, ?, ?)")
        .bind(id, email, topic, message, now).run();
    }
  } catch (err) {
    console.error("contact_store_failed", err && err.message);
    return json(500, { ok: false, error: "storage_failed" });
  }
  return json(200, { ok: true, id });
}

// ---- Analytics events -------------------------------------------------------
const PRIVATE_EVENT_KEYS = new Set(["sid", "attempt_id", "checkout_ref", "checkout_id", "session_id", "email"]);
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
const SERVER_ONLY_EVENTS = new Set([
  "checkout_started",
  "checkout_completed",
  "checkout_error",
  "checkout_expired",
  "payment_failed",
  "purchase",
  "refund",
  "paid_task",
  "trial_task",
]);

const eventRate = new Map();
const EVENT_RATE_WINDOW_MS = 60_000;
const EVENT_RATE_MAX = 120;

export function newEventId(prefix) {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return prefix + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Server-side events (verified purchase, refund, checkout_started) use evs_ ids.
export async function insertServerEvent(env, name, props) {
  if (!env || !env.DB || typeof name !== "string" || !EVENT_NAME_RE.test(name)) return false;
  const payload = {};
  if (props && typeof props === "object") {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || typeof v === "function") continue;
      payload[k] = v;
    }
  }
  if (env.SHIPSITE_EVENT_VERSION) payload.site_version_id = env.SHIPSITE_EVENT_VERSION;
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, '/', ?, ?, '') ON CONFLICT(id) DO NOTHING"
    )
      .bind(newEventId("evs_"), name, JSON.stringify(payload), new Date().toISOString())
      .run();
    return true;
  } catch (err) {
    console.error("event_store_failed", err && err.message);
    return false;
  }
}

export async function handleEvents(request, env) {
  const body = await readJson(request);
  if (!body || typeof body !== "object" || typeof body.name !== "string" || !body.name) {
    return json(400, { ok: false, error: "invalid_event" });
  }
  const name = body.name.slice(0, 80);
  if (!EVENT_NAME_RE.test(name)) return json(400, { ok: false, error: "invalid_event" });
  if (SERVER_ONLY_EVENTS.has(name)) return json(400, { ok: false, error: "rejected_event" });

  const visitor = request.headers.get("x-shipsite-qa-visit") || request.headers.get("cf-connecting-ip") || "";
  if (visitor) {
    const now = Date.now();
    const entry = eventRate.get(visitor);
    if (!entry || now - entry.start > EVENT_RATE_WINDOW_MS) {
      eventRate.set(visitor, { start: now, count: 1 });
    } else if (++entry.count > EVENT_RATE_MAX) {
      return json(429, { ok: false, error: "rate_limited" }, { "Retry-After": "60" });
    }
    if (eventRate.size > 5000) {
      for (const [key, value] of eventRate) {
        if (now - value.start > EVENT_RATE_WINDOW_MS) eventRate.delete(key);
      }
    }
  }

  const path = typeof body.path === "string" ? body.path.slice(0, 300) : "";
  // Aggregate mode: never retain session or attempt identifiers (sid stays empty).
  const props = {};
  if (body.props && typeof body.props === "object" && !Array.isArray(body.props)) {
    for (const [k, v] of Object.entries(body.props)) {
      if (PRIVATE_EVENT_KEYS.has(k)) continue;
      if (v === undefined || typeof v === "function") continue;
      props[k] = v;
    }
  }
  if (env.SHIPSITE_EVENT_VERSION) props.site_version_id = env.SHIPSITE_EVENT_VERSION;
  if (env.DB) {
    try {
      await env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, '')"
      )
        .bind(newEventId("evt_"), name, path, JSON.stringify(props), new Date().toISOString())
        .run();
    } catch (err) {
      console.error("event_store_failed", err && err.message);
    }
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

// ---- Plan / status ----------------------------------------------------------
export function planPayload() {
  return {
    ok: true,
    currency: "USD",
    plans: Object.values(TIERS),
    offers: Object.values(OFFERS),
    entryOffer: OFFERS["pro-intro"],
  };
}

export async function handleStatus(request, env) {
  const pay = paymentEnv(env);
  return json(200, {
    keysBound: Boolean(pay.secret),
    ready: Boolean(pay.secret) && pay.provider === "stripe",
    mode: pay.mode,
    project: env.SHIPSITE_PROJECT_ID || "",
    products: Object.keys(CHECKOUT_PLANS),
    provider: pay.provider,
  });
}
