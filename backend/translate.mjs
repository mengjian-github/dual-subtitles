// Dual Subtitles: cloud translation endpoint (Pro/Studio) and auth fallbacks.
import { json, readJson, newId, cookieValue } from "./core.mjs";

export const SAMPLE_CUES = [
  { index: 1, start: "00:00:01,000", end: "00:00:03,400", text: "The tide comes in before dawn." },
  { index: 2, start: "00:00:03,600", end: "00:00:06,200", text: "Nobody on the pier knows why." },
  { index: 3, start: "00:00:06,400", end: "00:00:09,100", text: "She waits with a lantern in her hand." },
];

export const CLOUD_SAMPLES = [
  {
    id: "pier-dawn",
    label: "A short pier scene",
    cues: SAMPLE_CUES,
  },
];

export function handleCloudTranslateSamples() {
  return json(200, { ok: true, samples: CLOUD_SAMPLES });
}

function cookieSessionTokens(request) {
  const out = [];
  const primary = cookieValue(request, "shipsite_session");
  if (primary) out.push(primary);
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (name !== "shipsite_session" && name !== "shipsite_session_hint" && name !== "ss_session") continue;
    let value = part.slice(i + 1).trim();
    try { value = decodeURIComponent(value); } catch { /* raw */ }
    if (value && !out.includes(value)) out.push(value);
  }
  return out;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Resolve the signed-in account from the platform auth kit's session cookie
// (shipsite_sessions: token_hash = sha256(token)).
async function requireAccount(request, env) {
  if (!env.DB) return null;
  const tokens = cookieSessionTokens(request).filter((t) => /^[A-Za-z0-9_-]{16,128}$/.test(t));
  for (const token of tokens) {
    const hash = await sha256Hex(token);
    try {
      const row = await env.DB.prepare(
        "SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? LIMIT 1"
      ).bind(hash).first();
      if (!row) continue;
      const rawExp = row.expires_at;
      let expMs = typeof rawExp === "number" ? rawExp : Date.parse(String(rawExp || ""));
      if (typeof rawExp === "number" && expMs < 1e12) expMs *= 1000;
      if (Number.isFinite(expMs) && expMs <= Date.now()) continue;
      return { accountId: row.user_sub || row.id || row.user_email, userId: row.id, email: row.user_email || "" };
    } catch { /* try next token */ }
  }
  return null;
}

const TIER_LIMITS = {
  free: 0,
  pro: 80,
  studio: 250,
};
const CUES_PER_FILE = 300;

function monthKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function accountTier(env, account) {
  if (!env.DB) return "free";
  const subs = [
    "SELECT tier, status FROM subscriptions WHERE account_id = ? OR account_id = ? LIMIT 1",
  ];
  try {
    const row = await env.DB.prepare(subs[0]).bind(account.accountId || "", account.email || "").first();
    if (row && row.status === "active" && ["pro", "studio"].includes(row.tier)) return row.tier;
  } catch { /* table may not exist yet */ }
  try {
    const row = await env.DB.prepare(
      "SELECT plan_key FROM shipsite_entitlements WHERE subject = ? AND status = 'active' ORDER BY current_period_end DESC LIMIT 1"
    ).bind("user:" + (account.accountId || account.email || "")).first();
    if (row) {
      const plan = String(row.plan_key || "");
      if (plan.startsWith("studio")) return "studio";
      if (plan.startsWith("pro")) return "pro";
    }
  } catch { /* table may not exist */ }
  return "free";
}

async function readQuota(env, account, period) {
  try {
    const row = await env.DB.prepare(
      "SELECT used FROM shipsite_cloud_usage WHERE account_id = ? AND period = ?"
    ).bind(account.accountId || account.email || "", period).first();
    return row ? Number(row.used) || 0 : 0;
  } catch { return 0; }
}

async function bumpQuota(env, account, period) {
  const id = account.accountId || account.email || "";
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_cloud_usage (account_id, period, used, updated_at_ms) VALUES (?, ?, 1, ?) " +
      "ON CONFLICT(account_id, period) DO UPDATE SET used = used + 1, updated_at_ms = excluded.updated_at_ms"
    ).bind(id, period, Date.now()).run();
  } catch { /* quota write is best-effort; the translate result stands */ }
}

function normalizeCues(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const cues = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (!c || typeof c !== "object") return null;
    const text = typeof c.text === "string" ? c.text.trim() : "";
    if (!text) return null;
    cues.push({
      index: Number.isFinite(Number(c.index)) ? Number(c.index) : i + 1,
      start: typeof c.start === "string" ? c.start : "",
      end: typeof c.end === "string" ? c.end : "",
      text,
    });
  }
  return cues;
}

export async function handleCloudTranslate(request, env) {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  if (request.method === "GET" && pathname === "/api/cloud-translate/samples") {
    return handleCloudTranslateSamples();
  }
  if (request.method !== "POST") {
    return json(405, { ok: false, error: "method_not_allowed" }, { Allow: "POST" });
  }

  const account = await requireAccount(request, env);
  if (!account) {
    return json(401, {
      ok: false,
      error: "unauthorized",
      message: "Sign in to use cloud translation.",
    });
  }

  const apiKey = env.LLM_API_KEY || env.GEMINI_API_KEY || "";
  if (!apiKey) {
    return json(503, {
      ok: false,
      error: "api_key_missing",
      message: "Cloud translation is not connected right now. Translate on your device in the tool meanwhile.",
    });
  }

  const body = await readJson(request);
  if (!body || typeof body !== "object") {
    return json(422, { ok: false, error: "invalid_input", message: "Send cues and a target language." });
  }
  const targetLang = String(body.target_lang || body.targetLanguage || "").trim().slice(0, 40);
  const sourceLang = String(body.source_lang || body.sourceLanguage || "auto").trim().slice(0, 40) || "auto";
  if (!targetLang) {
    return json(422, { ok: false, error: "invalid_input", field: "target_lang", message: "Choose a target language." });
  }
  const cues = normalizeCues(body.cues);
  if (!cues) {
    return json(422, { ok: false, error: "invalid_input", field: "cues", message: "Cues must be a non-empty list with text." });
  }
  if (cues.length > CUES_PER_FILE) {
    return json(413, {
      ok: false,
      error: "too_many_cues",
      limit: CUES_PER_FILE,
      message: `Cloud translation accepts up to ${CUES_PER_FILE} cues per file (you sent ${cues.length}).`,
    });
  }

  const tier = await accountTier(env, account);
  if (tier === "free") {
    return json(402, {
      ok: false,
      error: "upgrade_required",
      message: "Cloud translation is included in Pro and Studio. On-device translation stays free.",
    });
  }
  const limit = TIER_LIMITS[tier] || 0;
  const period = monthKey();
  const used = await readQuota(env, account, period);
  if (used >= limit) {
    return json(403, {
      ok: false,
      error: "quota_exhausted",
      quota: { limit, used, remaining: 0 },
      message: `Your ${tier === "studio" ? "Studio" : "Pro"} plan has used all ${limit} cloud-translated files this month.`,
    });
  }

  const idemHeader = request.headers.get("Idempotency-Key") || "";
  const idemKey = idemHeader ? `${account.accountId || account.email}:${idemHeader}`.slice(0, 200) : "";
  if (idemKey) {
    try {
      const prior = await env.DB.prepare("SELECT response FROM idempotency_keys WHERE key = ?").bind(idemKey).first();
      if (prior && prior.response) {
        return new Response(prior.response, {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
    } catch { /* no idempotency table yet */ }
  }

  const prompt =
    `Translate each subtitle cue into ${targetLang}${sourceLang !== "auto" ? ` from ${sourceLang}` : ""}. ` +
    `Keep the tone natural and subtitle-length. Return a JSON array of {"index":number,"text":"..."} for every cue, no other text.`;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: `${prompt}\n${JSON.stringify(cues)}` }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );
    if (res.status === 429) {
      return json(429, { ok: false, error: "rate_limited", message: "Cloud translation is busy right now. Try again in a moment." });
    }
    if (!res.ok) {
      return json(502, { ok: false, error: "provider_error", message: "The translation service did not answer. Try again." });
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
    let translated = [];
    try { translated = JSON.parse(text); } catch { translated = []; }
    if (!Array.isArray(translated)) translated = [];
    const byIndex = new Map(translated.map((t) => [Number(t && t.index), t && typeof t.text === "string" ? t.text : ""]));
    const outCues = cues.map((c, i) => ({
      index: c.index,
      start: c.start,
      end: c.end,
      text: byIndex.get(c.index) || byIndex.get(i + 1) || "",
    }));
    if (!outCues.some((c) => c.text)) {
      return json(502, { ok: false, error: "provider_empty", message: "The translation service returned no cues. Try again." });
    }
    await bumpQuota(env, account, period);
    const remaining = Math.max(0, limit - (used + 1));
    const payload = {
      ok: true,
      cues: outCues,
      source_lang: sourceLang,
      target_lang: targetLang,
      usage: { input_cues: cues.length, output_cues: outCues.filter((c) => c.text).length },
      quota: { limit, used: used + 1, remaining },
    };
    if (idemKey) {
      try {
        await env.DB.prepare("INSERT OR REPLACE INTO idempotency_keys (key, response, created_at_ms) VALUES (?, ?, ?)")
          .bind(idemKey, JSON.stringify(payload), Date.now()).run();
      } catch { /* best-effort */ }
    }
    return json(200, payload);
  } catch (err) {
    console.error("cloud_translate_failed", err && err.message);
    return json(502, { ok: false, error: "provider_unreachable", message: "Could not reach the translation service. Check your connection and retry." });
  }
}

// ---- Auth fallbacks (used when the sign-in broker is not bound) -------------
// Sessions are the platform kit's shipsite_sessions rows
// (token_hash = sha256 hex of the shipsite_session cookie token).
const SESSION_COOKIE = "shipsite_session";
const SESSION_HINT_COOKIE = "shipsite_session_hint";

function wantsJson(request) {
  const mode = (request.headers.get("sec-fetch-mode") || "").toLowerCase();
  if (mode === "navigate" || mode === "nested-navigate") return false;
  const accept = (request.headers.get("accept") || "").toLowerCase();
  return accept.includes("application/json") && !accept.includes("text/html");
}

async function readSessionRow(request, env) {
  if (!env.DB) return null;
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token || !/^[A-Za-z0-9_-]{16,128}$/.test(token)) return null;
  try {
    const tokenHash = await sha256Hex(token);
    const row = await env.DB.prepare(
      "SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? LIMIT 1"
    ).bind(tokenHash).first();
    if (!row) return null;
    const raw = row.expires_at;
    let exp = typeof raw === "number" ? raw : Date.parse(String(raw || ""));
    if (typeof raw === "number" && exp < 1e12) exp *= 1000;
    if (!Number.isFinite(exp) || exp <= Date.now()) return null;
    return row;
  } catch {
    return null;
  }
}

async function fallbackMe(request, env) {
  const row = await readSessionRow(request, env);
  if (!row) return json(401, { signedIn: false });
  let name = null;
  let picture = null;
  try {
    const identity = await env.DB.prepare(
      "SELECT name, picture FROM shipsite_auth_identities WHERE user_sub = ? LIMIT 1"
    ).bind(String(row.user_sub || "")).first();
    if (identity) {
      name = identity.name || null;
      picture = identity.picture || null;
    }
  } catch { /* identity table is optional */ }
  let plan = "free";
  let subscription = false;
  try {
    const keys = [row.user_sub, row.user_email].filter((v) => typeof v === "string" && v.trim());
    for (const key of keys) {
      const sub = await env.DB.prepare(
        "SELECT tier FROM subscriptions WHERE lower(account_id) = lower(?) AND status = 'active' ORDER BY updated_at_ms DESC LIMIT 1"
      ).bind(key).first();
      if (sub && sub.tier) {
        plan = String(sub.tier);
        subscription = true;
        break;
      }
    }
  } catch { /* plans table is optional */ }
  return json(200, {
    signedIn: true,
    user: {
      email: String(row.user_email || ""),
      name,
      picture,
    },
    plan,
    subscription,
  });
}

async function fallbackLogout(request, env) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (token && env.DB) {
    try {
      const tokenHash = await sha256Hex(token);
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(tokenHash).run();
    } catch { /* best-effort session cleanup */ }
  }
  const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
  const headers = new Headers({ "Cache-Control": "no-store" });
  headers.append("Set-Cookie", `${SESSION_COOKIE}=; Path=/;${secure} HttpOnly; SameSite=Lax; Max-Age=0`);
  headers.append("Set-Cookie", `${SESSION_HINT_COOKIE}=; Path=/;${secure} SameSite=Lax; Max-Age=0`);
  if (wantsJson(request)) {
    headers.set("Content-Type", "application/json");
    return new Response(JSON.stringify({ ok: true, signedIn: false }), { status: 200, headers });
  }
  headers.set("Location", new URL(request.url).origin + "/");
  return new Response(null, { status: 303, headers });
}

// No direct Google OAuth flow is configured on this site: the platform broker
// serves /api/auth/google/* itself while bound (handleShipsiteAuth). Without a
// configured provider, sign-in says it is unavailable instead of dead-ending.
function signInUnavailable(request) {
  if (wantsJson(request)) return json(409, { error: "google_auth_not_configured" });
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL(request.url).origin + "/?sign_in=google_auth_not_configured",
      "Cache-Control": "no-store",
    },
  });
}

export async function authFallback(request, env) {
  const p = new URL(request.url).pathname;
  if (p === "/api/auth/config" || p === "/api/auth/status") {
    return json(200, { sign_in_ready: false });
  }
  if (p === "/api/auth/me") {
    return await fallbackMe(request, env);
  }
  if (p === "/api/auth/logout") {
    return await fallbackLogout(request, env);
  }
  if (p === "/api/auth/google/start" || p === "/api/auth/google/callback") {
    return signInUnavailable(request);
  }
  return json(404, { ok: false, error: "not_found" });
}
