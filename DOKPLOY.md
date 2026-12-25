# Deploying Social Post Formatter on Dokploy

**Skool & Social Post Formatter** is a 100% static client-side app (`index.html`, `src/`, and `vendor/mermaid.min.js`) with zero build steps and zero runtime dependencies.

> **Important:** Deploy with **HTTPS** enabled in Dokploy. Browsers restrict one-click **Copy** and **Copy PNG** clipboard buttons to `localhost` or HTTPS origins.

---

## Environment Variables (`.env`)

**None required!** Because this is a pure static client-side app served by Caddy, you can leave Dokploy's **Environment** tab completely blank. See [`.env.example`](.env.example) for details (it only lists commented optional variables for the local Node.js server/CLI).

---

## Option 1: Docker + Caddy (Recommended — Already Included in Repo)

`Dockerfile` and `Caddyfile` are already set up at the root of this repository:

- **[`Caddyfile`](Caddyfile):** Serves `/srv` on port `80` with `zstd`/`gzip` compression, security headers, 7-day caching on `/vendor/*`, and `no-cache` on `index.html` and `/src/*`.
- **[`Dockerfile`](Dockerfile):** Uses `caddy:2-alpine` and copies **only** the static browser assets (`index.html`, the 7 browser modules in `src/`, and `vendor/mermaid.min.js`) — no Node.js, CLI scripts, tests, or samples.
- **[`docker-compose.yml`](docker-compose.yml):** Included so Dokploy works whether you create an **Application** (`Dockerfile` build) or a **Compose** service (uses `expose: ["80"]` for Traefik without host port conflicts).

### Deploy in Dokploy

1. In Dokploy, open your project → **Create Service** → **Application**.
2. **Source:** Connect **GitHub** and select:
   - Repository: `bcardi0427/social-post-formatter`
   - Branch: `main`
3. **Build Type:** Select **`Dockerfile`** (path: `Dockerfile`).
4. **Deploy:** Click **Deploy**.
5. **Domains:** Add your domain (e.g., `skool.yourdomain.com`):
   - **Container Port:** `80`
   - **HTTPS:** Enabled (`Let's Encrypt`)
6. Point your DNS `A` record for the subdomain to your Dokploy server IP.

---

## Option 2: Dokploy Built-In Static Build (No `Dockerfile` Needed)

If you prefer not to add a `Dockerfile`:

1. Create an **Application** pointing to `bcardi0427/social-post-formatter` (`main`).
2. **Build Type:** Select **`Static`**.
3. **Publish Directory:** `.` *(or a folder containing only `index.html`, `src/`, and `vendor/`)*
4. Add your **Domain** with **HTTPS** enabled and click **Deploy**.

> **Privacy tip:** Because `social-post-formatter` runs entirely in the visitor's browser, nothing is uploaded, logged, or saved to your Dokploy server.

---

## Optional: Auto-Deploy on Push

1. Open the app's **General** tab in Dokploy and enable **Auto Deploy** (or copy the Webhook URL to GitHub → **Settings** → **Webhooks**).
2. Every push to `main` will automatically rebuild and redeploy.

## Quick Verification After Deploy

Open `https://<your-domain>` and confirm:
- **HTTP 200** on `/`, `/src/app.js`, `/src/converter.js`, `/src/rtf-parser.js`, and `/vendor/mermaid.min.js`
- Click **Mermaid Sample** → diagram renders cleanly as a 2× PNG with **Copy PNG** working
- Click **RTF Sample** → badge switches to **RTF** and **Facebook** mode shows Sans-Serif text, `Label — URL`, plain `#hashtags`, and the `18× ━` divider
