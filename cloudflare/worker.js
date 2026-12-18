const ALLOWED_ORIGINS = new Set(["https://123idkgames456.github.io"]);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp"]);

function response(body, status, origin) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (!ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", { status: 403 });
    if (request.method === "OPTIONS") return response("{}", 200, origin);

    const url = new URL(request.url);
    if (url.pathname === "/upload" && request.method === "POST") {
      if (!env.GITHUB_UPLOAD_TOKEN) return response(JSON.stringify({ error: "Upload service is not configured" }), 503, origin);
      try {
        const body = await request.json();
        const mime = String(body.mime || "");
        const name = String(body.name || "");
        const data = String(body.data || "");
        if (!IMAGE_TYPES.has(mime)) return response(JSON.stringify({ error: "Unsupported image type" }), 415, origin);
        if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(name) || name.includes("..")) {
          return response(JSON.stringify({ error: "Invalid filename. Use letters, numbers, dots, dashes or underscores." }), 400, origin);
        }
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return response(JSON.stringify({ error: "Invalid image data" }), 400, origin);
        const estimatedBytes = Math.floor(data.length * 3 / 4);
        if (!estimatedBytes || estimatedBytes > MAX_IMAGE_BYTES) return response(JSON.stringify({ error: "Image must be 8 MB or smaller" }), 413, origin);
        const github = await fetch("https://api.github.com/repos/123IdkGames456/chat-app2/contents/library/" + encodeURIComponent(name), {
          method: "PUT",
          headers: {
            "Authorization": "Bearer " + env.GITHUB_UPLOAD_TOKEN,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: "Upload image to Library: " + name,
            content: data,
            branch: "main"
          })
        });
        const result = await github.json().catch(() => ({}));
        if (!github.ok) {
          const message = github.status === 409 || github.status === 422
            ? "That filename may already exist. Choose a different name."
            : "GitHub could not save the image (" + github.status + ")";
          return response(JSON.stringify({ error: message }), github.status === 409 || github.status === 422 ? 409 : 502, origin);
        }
        return response(JSON.stringify({ ok: true, path: "library/" + name, url: result.content?.download_url || "" }), 201, origin);
      } catch (error) {
        return response(JSON.stringify({ error: "Could not process the image upload" }), 400, origin);
      }
    }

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
