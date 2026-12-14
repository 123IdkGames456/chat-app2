# Optional Cloudflare TURN relay

ChatApp2 currently uses PeerJS Cloud for signaling and WebRTC for data. This optional Worker provides short-lived Cloudflare TURN credentials for networks where direct WebRTC connections are blocked.

## Important

- Optional. ChatApp2 still starts with Cloudflare STUN and Google STUN if no Worker URL is configured.
- Requires a Cloudflare account and a TURN key.
- Cloudflare documents TURN at $0.05 per real-time GB outbound, with a 1,000 GB monthly free tier. Check current pricing before enabling it.
- Never put the TURN key secret in `index.html`, GitHub, or browser code. Keep it only as a Worker secret.
- The Worker allows the GitHub Pages origin `https://123idkgames456.github.io` only.

## Setup

1. In Cloudflare, open **Realtime > TURN Server** and create a TURN key.
2. Install Wrangler and authenticate to your own Cloudflare account.
3. From this folder, deploy the Worker: `npx wrangler deploy`.
4. Set the secrets using the values from the TURN key:
   - `npx wrangler secret put TURN_KEY_ID`
   - `npx wrangler secret put TURN_KEY_API_TOKEN`
5. Copy the Worker URL ending in `/turn-credentials`.
6. In ChatApp2, open **Connection settings**, paste the full HTTPS URL into **Cloudflare TURN Worker URL**, and save.
7. Refresh every device. The app fetches fresh one-hour ICE credentials when it starts.

If you use a custom domain for ChatApp2, add that exact origin to `ALLOWED_ORIGINS` in `worker.js` before deploying.

The browser calls the Worker. The Worker uses server-side secrets to request temporary ICE credentials from Cloudflare. The permanent TURN key secret never reaches the browser.
