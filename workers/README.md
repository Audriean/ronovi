# Cloudflare Pages isolation proxy

GitHub Pages cannot set the COOP/COEP response headers required by the threaded WebClient. This Worker proxies the existing Pages site and adds those headers without moving the site files.

1. In Cloudflare, create a Worker and deploy `github-pages-coi.js` from this directory.
2. Enable a `workers.dev` hostname or bind the Worker to a hostname you control.
3. Open `<worker-origin>/ronovi/webclient/WebClient.html` (preserving the `/ronovi` path).
4. In the browser console, confirm `self.crossOriginIsolated` is `true` and check that the document response includes `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`.

`require-corp` may block cross-origin resources that do not opt in through CORS or CORP. The Worker only proxies requests to the fixed `audriean.github.io` origin; it does not proxy the WHIP transport endpoint.
