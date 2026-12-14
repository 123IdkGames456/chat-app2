const ALLOWED_ORIGINS = new Set(["https://123idkgames456.github.io"]);

function response(body, status, origin) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!ALLOWED_ORIGINS.has(origin)) {
      return new Response("Origin not allowed", { status: 403 });
    }
    if (request.method === "OPTIONS") return response("{}", 200, origin);

    const url = new URL(request.url);
    if (url.pathname !== "/turn-credentials" || request.method !== "GET") {
      return response(JSON.stringify({ error: "Not found" }), 404, origin);
    }
    if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) {
      return response(JSON.stringify({ error: "TURN secrets are not configured" }), 503, origin);
    }

    try {
      const upstream = await fetch(
        "https://rtc.live.cloudflare.com/v1/turn/keys/" + encodeURIComponent(env.TURN_KEY_ID) + "/credentials/generate-ice-servers",
        {
          method: "POST",
          headers: {
            "Authorization": "Bearer " + env.TURN_KEY_API_TOKEN,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ ttl: 3600 })
        }
      );
      if (!upstream.ok) {
        return response(JSON.stringify({ error: "Cloudflare TURN credential request failed", status: upstream.status }), 502, origin);
      }
      const parsed = await upstream.json();
      if (!Array.isArray(parsed.iceServers) || parsed.iceServers.length === 0) {
        return response(JSON.stringify({ error: "Cloudflare returned no ICE servers" }), 502, origin);
      }
      return response(JSON.stringify({ iceServers: parsed.iceServers }), 200, origin);
    } catch (error) {
      return response(JSON.stringify({ error: "Could not create TURN credentials" }), 502, origin);
    }
  }
};
