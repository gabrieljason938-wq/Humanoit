// Cloudflare Worker for Humanoit (Momentum Human Rig edition).
// Serves static assets via ASSETS binding and streams Apache 2.0 MHR v1.2.2
// assets from Cloudflare R2 (MHR_ASSETS) without exposing any restricted
// Epic MetaHuman or Content Library files.

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; connect-src 'self' data: blob: http://127.0.0.1:5868 ws://127.0.0.1:5867 ws://127.0.0.1:15867 ws://127.0.0.1:25867"
}

const ALLOWED_R2_OBJECTS = new Map([
  ['/body/momentum.fmr', { key: 'body/momentum.fmr', type: 'application/octet-stream' }],
  ['/body/LICENSE.txt', { key: 'body/LICENSE.txt', type: 'text/plain; charset=utf-8' }],
  ['/body/NOTICE.txt', { key: 'body/NOTICE.txt', type: 'text/plain; charset=utf-8' }]
])

async function serveR2(request, env, entry) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
  }
  if (!env.MHR_ASSETS) {
    return new Response('Momentum Human Rig asset store not configured', {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' }
    })
  }
  const object =
    request.method === 'HEAD'
      ? await env.MHR_ASSETS.head(entry.key)
      : await env.MHR_ASSETS.get(entry.key)
  if (!object) {
    return new Response('Asset not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }

  const headers = new Headers()
  headers.set('Content-Type', entry.type)
  headers.set('Content-Length', String(object.size))
  headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  if (object.httpEtag) headers.set('ETag', object.httpEtag)

  if (request.headers.get('If-None-Match') === object.httpEtag) {
    return new Response(null, { status: 304, headers })
  }

  return new Response(request.method === 'HEAD' ? null : object.body, { status: 200, headers })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const { pathname } = url

    // Health check endpoint (non-sensitive)
    if (pathname === '/health') {
      return Response.json(
        {
          ok: true,
          engine: 'momentum',
          model: 'MHR v1.2.2 (Apache 2.0)',
          r2Bound: Boolean(env.MHR_ASSETS)
        },
        { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } }
      )
    }

    // Explicitly refuse restricted MetaHuman / non-MIT Content Library routes
    if (pathname.startsWith('/character/') || pathname.startsWith('/library/')) {
      return new Response('Restricted assets are not hosted on this deployment.', {
        status: 404,
        headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' }
      })
    }

    // Serve Apache 2.0 Momentum Human Rig archive from R2
    const r2Entry = ALLOWED_R2_OBJECTS.get(pathname)
    if (r2Entry) {
      return serveR2(request, env, r2Entry)
    }

    // Route /editor cleanly to editor.html
    let assetRequest = request
    if (pathname === '/editor') {
      const editorUrl = new URL(request.url)
      editorUrl.pathname = '/editor.html'
      assetRequest = new Request(editorUrl, request)
    } else if (pathname === '/') {
      const indexUrl = new URL(request.url)
      indexUrl.pathname = '/index.html'
      assetRequest = new Request(indexUrl, request)
    }

    const response = await env.ASSETS.fetch(assetRequest)

    // Ensure consistent caching and security headers
    const headers = new Headers(response.headers)
    const isHtmlOrWorker =
      pathname === '/' ||
      pathname === '/editor' ||
      pathname.endsWith('.html') ||
      pathname === '/pack-worker.js'
    const isImmutable =
      pathname.startsWith('/assets/') ||
      pathname.endsWith('.wasm') ||
      pathname.startsWith('/hair-solver/')

    if (isHtmlOrWorker) {
      headers.set('Cache-Control', 'no-cache')
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v)
    } else if (isImmutable) {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable')
      headers.set('X-Content-Type-Options', 'nosniff')
    } else if (!headers.has('X-Content-Type-Options')) {
      headers.set('X-Content-Type-Options', 'nosniff')
    }

    if (pathname.endsWith('.wasm')) {
      headers.set('Content-Type', 'application/wasm')
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    })
  }
}
