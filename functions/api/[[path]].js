import { handle } from "../../server/api.js";

export function onRequest({ request, env }) {
  return handle(
    request,
    env.DB,
    request.headers.get("CF-Connecting-IP") || "local",
    env,
  );
}
