// Dual Subtitles: API dispatcher mounted by worker.mjs for /api/*.
import {
  json,
  handleContact,
  handleEvents,
  planPayload,
  handleStatus,
} from "./core.mjs";
import { handleCheckout, handleReturn, handleWebhook, handlePortal, handleRestore } from "./pay.mjs";
import { handleCloudTranslate, authFallback } from "./translate.mjs";

export async function handleSiteApi(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  try {
    // Sign-in fallbacks run only after the mounted platform auth kit returned
    // null in worker.mjs (broker unbound). /api/pay/relay is handled there too.
    if (
      path === "/api/auth/config" ||
      path === "/api/auth/status" ||
      path === "/api/auth/me" ||
      path === "/api/auth/logout" ||
      path === "/api/auth/google/start" ||
      path === "/api/auth/google/callback"
    ) {
      return await authFallback(request, env);
    }
    if (path === "/api/_site/contact") {
      if (method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });
      return await handleContact(request, env);
    }
    if (path === "/api/_site/events") {
      if (method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });
      return await handleEvents(request, env);
    }
    if (path === "/api/pay/plan") return json(200, planPayload());
    if (path === "/api/pay/status") return await handleStatus(request, env);
    if (path === "/api/pay/checkout") {
      if (method !== "GET") return json(405, { ok: false, error: "method_not_allowed" });
      return await handleCheckout(request, env);
    }
    if (path === "/api/pay/return") return await handleReturn(request, env);
    if (path === "/api/pay/webhook") {
      if (method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });
      return await handleWebhook(request, env);
    }
    if (path === "/api/pay/portal") return await handlePortal(request, env);
    if (path === "/api/pay/restore") return await handleRestore(request, env);
    if (path === "/api/cloud-translate/samples") {
      if (method !== "GET") return json(405, { ok: false, error: "method_not_allowed" });
      return await handleCloudTranslate(request, env);
    }
    if (path === "/api/cloud-translate") {
      if (method !== "POST") return json(405, { ok: false, error: "method_not_allowed" });
      return await handleCloudTranslate(request, env);
    }
    return json(404, { ok: false, error: "not_found" });
  } catch (err) {
    console.error("api_error", path, err && err.message);
    return json(500, { ok: false, error: "internal_error" });
  }
}
