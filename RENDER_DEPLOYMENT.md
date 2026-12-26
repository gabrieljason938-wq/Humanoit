# Humanoit — Render Deployment Guide (Public Momentum Edition)

This guide deploys the **public Apache 2.0 Momentum Human Rig (MHR v1.2.2)** build of Humanoit as a **Free Render Static Site** using `render.yaml` and `scripts/build-render.mjs`.

The local private **Epic MetaHuman** pipeline (`npm run dev` → `output/local-epic/`, assets in `<YOUR_HUMANOIT_HOME>`) and the Cloudflare build (`npm run build:cloudflare` → `output/web/`) remain completely separate and untouched.

## Architecture

- **Type**: Render Static Site (`runtime: static`, Free plan — no cold starts, automatic HTTPS)
- **Build command**: `npm ci && npm run build:render`
- **Publish directory**: `output/render`
- **Model asset**: `output/render/body/momentum.fmr` (42,592,437 bytes / 40.62 MiB, SHA-256 `b584baefddb3e20e293329398f0d48749d9733900e2080cacdb0b72e6a4e5336`), downloaded and SHA-256 verified during build from `MOMENTUM_FMR_URL` (never committed to Git).
- **License notices shipped**: `body/LICENSE.txt`, `body/NOTICE.txt` (Meta MHR v1.2.2 Apache 2.0), `hair-solver/LICENSE`, `hair-solver/NOTICE.txt`, and `licenses/index.html`.
- **Rewrites**: `/editor` and `/editor/` → `/editor.html`.
- **Restricted routes**: `/character/*` and `/library/*` do not exist in `output/render` and return HTTP 404.

## What Must NEVER Be Uploaded to GitHub or Render

- `<YOUR_HUMANOIT_HOME>` (local private Epic assets directory)
- `.env.local` or any `.env*` file
- MetaHuman / Epic CharacterRuntime or Materials assets
- `output/local-epic/`, `output/web/`, `output/render/`, `.wrangler/`
- API keys, tokens, or credentials

All of these are already excluded by `.gitignore`.

## Step 1 — Push This Project to Your Own GitHub Repository

This folder is currently an extracted archive with no `.git` directory.

```powershell
Set-Location "<YOUR_PROJECT_DIR>"
git init
git branch -M main
git add .
git status   # Confirm .env.local, output/, and private assets are NOT staged
git commit -m "Prepare Humanoit public Momentum Render deployment"
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

## Step 2 — Host the Apache 2.0 `momentum.fmr` Archive (GitHub Release)

Create a public release (for example tag `mhr-v1.2.2`) on your GitHub repository and attach:
- `<YOUR_HUMANOIT_HOME>\PrivateAssets\Epic\Addons\body\momentum.fmr`
- `public\body\LICENSE.txt`
- `public\body\NOTICE.txt`

Copy the direct HTTPS download URL for `momentum.fmr`, e.g.:
`https://github.com/<YOUR_USERNAME>/<YOUR_REPO>/releases/download/mhr-v1.2.2/momentum.fmr`

(Do **not** attach any MetaHuman or Epic Content Library files.)

## Step 3 — Deploy on Render Using the Blueprint (`render.yaml`)

1. Sign in to [Render](https://dashboard.render.com/) and connect your GitHub account.
2. Click **New + → Blueprint**.
3. Select your `<YOUR_USERNAME>/<YOUR_REPO>` repository (branch `main`).
4. Render detects `render.yaml` (`humanoit-momentum`, Static Site).
5. When prompted for `MOMENTUM_FMR_URL`, paste the HTTPS GitHub Release URL from Step 2.
6. Click **Apply** to build and deploy.

Your public site will be served at `https://<service-name>.onrender.com` (and `/editor`).

## Local Verification Build (Without Uploading Anything)

```powershell
Set-Location "<YOUR_PROJECT_DIR>"
$env:HUMANOIT_MOMENTUM_FMR = "<YOUR_HUMANOIT_HOME>\PrivateAssets\Epic\Addons\body\momentum.fmr"
npm run build:render
```

## Known Public Limitations vs. Local Epic Engine

- The public Render site runs the **Momentum Human Rig (MHR v1.2.2, Apache 2.0)** browser engine, not the private Epic MetaHuman engine.
- Local Companion / native cloth baking / private Content Library / Epic skin-detail packages are unavailable publicly.
- Free Static Sites include 100 GB/month outbound bandwidth (note: each cold browser load downloads the ~40.6 MiB gzipped `momentum.fmr`, which is then cached immutably by the browser).
