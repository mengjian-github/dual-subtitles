// Dual Subtitles: API dispatcher mounted by worker.mjs for /api/*.
import { handleShipsiteAuth } from "../lib/shipsite-auth.mjs";
import { handleShipsiteRelay } from "../lib/shipsite-relay.mjs";
import {
  json,
  handleContact,
  handleEvents,
  planPayload,
  handleStatus,
} from "./core.mjs";
import { handleCheckout, handleReturn, handleWebhook, handlePortal, fulfillStripeEvent } from "./pay.mjs";
import { handleCloudTranslate } from "./translate.mjs";
import { handleAuthFallback } from "./auth.mjs";

export async function handleSiteApi(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  try {
    // Platform kit: sign-in bridge first, then payment relay when bound.
    if (typeof handleShipsiteAuth === "function" && path.startsWith("/api/auth")) {
      const authRes = await handleShipsiteAuth(request, env, { projectId: env.SHIPSITE_PROJECT_ID || "" });
      if (authRes) return authRes;
      return await handleAuthFallback(request, env);
    }
    if (typeof handleShipsiteRelay === "function" && path.startsWith("/api/pay/relay")) {
      const relayRes = await handleShipsiteRelay(request, env, {
        projectId: env.SHIPSITE_PROJECT_ID || "",
        fulfill: (event, e) => fulfillStripeEvent(event, e),
      });
      if (relayRes) return relayRes;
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
