// Dual Subtitles: site-owned sign-in fallbacks used when the platform auth
// kit (lib/shipsite-auth.mjs) is unbound. Sessions live in the same
// shipsite_sessions table the kit writes (token_hash = SHA-256 hex of the
// shipsite_session cookie token, expires_at ISO), so both paths share sessions.
import { json } from "./core.mjs";

function sha256Hex(value) {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(String(value)))
    .then((buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join(""));
}

function cookieValueOf(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) {
      try { return decodeURIComponent(part.slice(eq + 1).trim()); } catch { return part.slice(eq + 1).trim(); }
    }
  }
  return "";
}

function expiryMs(raw) {
  if (typeof raw === "number") return raw < 1e12 ? raw * 1000 : raw;
  const parsed = Date.parse(String(raw || ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function clearCookie(name, httpOnly) {
  return `${name}=; Path=/; Max-Age=0; SameSite=Lax; Secure${httpOnly ? "; HttpOnly" : ""}`;
}

function isBrowserNavigation(request) {
  const accept = (request.headers.get("accept") || "").toLowerCase();
  const marker = (request.headers.get("x-requested-with") || "").toLowerCase();
  if (marker === "fetch" || accept.includes("application/json")) return false;
  if (request.method === "GET" || request.method === "HEAD") return true;
  return accept.includes("text/html");
}

function signInUnavailable(request) {
  const url = new URL(request.url);
  if (isBrowserNavigation(request) && !(request.headers.get("accept") || "").toLowerCase().includes("application/json")) {
    return new Response(null, {
      status: 302,
      headers: { Location: `${url.origin}/?sign_in=unavailable#tool`, "Cache-Control": "no-store" },
    });
  }
  return json(409, { ok: false, error: "sign_in_unavailable" });
}

async function readSession(request, env) {
  if (!env.DB) return null;
  const token = cookieValueOf(request, "shipsite_session");
  if (!token || token.length < 16 || token.length > 256) return null;
  const hash = await sha256Hex(token);
  let row = null;
  try {
    row = await env.DB.prepare("SELECT * FROM shipsite_sessions WHERE token_hash = ? LIMIT 1")
      .bind(hash).first();
  } catch {
    return null;
  }
  if (!row) return null;
  if (expiryMs(row.expires_at) <= Date.now()) return null;
  return { token, hash, row };
}

async function planForSession(env, row) {
  const result = { plan: "free", subscription: false };
  if (!env.DB) return result;
  const sub = String(row.user_sub || "");
  const email = String(row.user_email || "");
  try {
    const candidates = [sub, email].filter(Boolean);
    for (const key of candidates) {
      const s = await env.DB.prepare(
        "SELECT tier, provider_subscription_id FROM subscriptions WHERE account_id = ? AND status = 'active' LIMIT 1"
      ).bind(key).first();
      if (s && s.tier) {
        const tier = String(s.tier);
        result.plan = tier.startsWith("studio") ? "studio" : tier.startsWith("pro") ? "pro" : tier;
        result.subscription = Boolean(s.provider_subscription_id);
        return result;
      }
    }
  } catch { /* no subscription table yet */ }
  return result;
}

export async function handleAuthFallback(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (path === "/api/auth/config" || path === "/api/auth/status") {
    // No direct Google client handler is configured on this site; the broker
    // module answers first when the platform binds it.
    return json(200, { sign_in_ready: false });
  }

  if (path === "/api/auth/google/start" || path === "/api/auth/google/callback") {
    // Without a configured provider, say sign-in is unavailable (browser
    // redirect, JSON 409 for fetch) and never create a session.
    return signInUnavailable(request);
  }

  if (path === "/api/auth/me") {
    const session = await readSession(request, env);
    if (!session) return json(401, { signedIn: false });
    const row = session.row;
    const plan = await planForSession(env, row);
    const email = String(row.user_email || "");
    const name = row.user_name ?? row.name ?? null;
    const picture = row.user_picture ?? row.picture ?? null;
    return json(200, {
      signedIn: true,
      user: {
        email,
        name: name == null ? null : String(name),
        picture: picture == null ? null : String(picture),
      },
      plan: plan.plan,
      subscription: plan.subscription,
    });
  }

  if (path === "/api/auth/logout") {
    if (method !== "POST" && method !== "GET" && method !== "HEAD") {
      return json(405, { ok: false, error: "method_not_allowed" });
    }
    const token = cookieValueOf(request, "shipsite_session");
    if (token && env.DB) {
      try {
        const hash = await sha256Hex(token);
        await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(hash).run();
      } catch { /* table absent: cookies still clear */ }
    }
    const headers = new Headers({ "Cache-Control": "no-store" });
    headers.append("Set-Cookie", clearCookie("shipsite_session", true));
    headers.append("Set-Cookie", clearCookie("shipsite_session_hint", false));
    if (isBrowserNavigation(request)) {
      headers.set("Location", `${url.origin}/`);
      return new Response(null, { status: 303, headers });
    }
    headers.set("Content-Type", "application/json; charset=utf-8");
    return new Response(JSON.stringify({ ok: true, signedIn: false }), { status: 200, headers });
  }

  return json(404, { ok: false, error: "not_found" });
}
