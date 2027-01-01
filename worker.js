const CUSTOM_404_PATH = /^\/404(?:\.html|\/?)$/;
const CANONICAL_HOST = "cyroz.net";
const WWW_HOST = `www.${CANONICAL_HOST}`;

const DRIVE = {
  FOLDER_ID: '1LCxTPh6hYsNyXZ5dvnokackviwAKHvLi',
  API_KEY: 'AIzaSyCpy-rEO1nopWSSWFuvrWDpelidsV2gpl4',
};
const FILES = "https://www.googleapis.com/drive/v3/files";

async function driveRequest(url, range) {
  url.searchParams.set("key", DRIVE.API_KEY);
  const headers = new Headers({ Referer: "https://cyroz.net/" });
  if (range) headers.set("Range", range);
  for (let attempt = 0; attempt < 2; attempt++) {
    // Limit the wait for headers without cutting off a slow audio stream.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url, { headers, signal: controller.signal });
      if (attempt || response.status < 500) return response;
      await response.body?.cancel();
    } catch (error) {
      if (attempt) throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

async function beatCatalog() {
  const key = "https://cyroz.net/api/beats?cache=catalog-v1";
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit.json();

  const url = new URL(FILES);
  url.searchParams.set("q", "'" + DRIVE.FOLDER_ID + "' in parents and trashed=false");
  url.searchParams.set("fields", "files(id,name,mimeType,modifiedTime,size)");
  url.searchParams.set("orderBy", "modifiedTime desc");
  url.searchParams.set("pageSize", "100");
  const response = await driveRequest(url);
  if (!response.ok) throw new Error("Drive catalog unavailable");
  const { files } = await response.json();
  const beats = files.filter(file => file.mimeType.startsWith("audio/") ||
    /\.(mp3|wav|flac|ogg|m4a|aac)$/i.test(file.name));
  await cache.put(key, Response.json(beats, { headers: { "Cache-Control": "public, max-age=60" } }));
  return beats;
}

async function serveBeats(request, id) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const files = await beatCatalog();
  if (!id) return Response.json({ files });

  // Only serve files from the public beats folder, never arbitrary Drive IDs.
  const file = files.find(item => item.id === id);
  if (!file) return new Response(null, { status: 404 });
  const headers = new Headers({
    "Content-Type": file.mimeType.startsWith("audio/") ? file.mimeType : "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
  });
  if (request.method === "HEAD") {
    if (file.size) headers.set("Content-Length", file.size);
    return new Response(null, { headers });
  }

  const range = request.headers.get("Range");
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/i.test(range)) {
    return new Response(null, { status: 416 });
  }
  const url = new URL(FILES + "/" + id);
  url.searchParams.set("alt", "media");
  const upstream = await driveRequest(url, range);
  if (!upstream.ok && upstream.status !== 416) {
    await upstream.body?.cancel();
    return new Response(null, { status: 502 });
  }
  for (const name of ["Content-Range", "Content-Length", "ETag", "Last-Modified"]) {
    if (upstream.headers.has(name)) headers.set(name, upstream.headers.get(name));
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

function isHttpRequest(request, url) {
  if (url.protocol === "http:") return true;

  try {
    return JSON.parse(request.headers.get("CF-Visitor") ?? "{}").scheme === "http";
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (
      url.hostname === WWW_HOST ||
      (url.hostname === CANONICAL_HOST && isHttpRequest(request, url))
    ) {
      url.hostname = CANONICAL_HOST;
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }

    const beats = /^\/api\/beats(?:\/([A-Za-z0-9_-]+))?$/.exec(url.pathname);
    if (beats) {
      try {
        return await serveBeats(request, beats[1]);
      } catch {
        return new Response("Beat preview unavailable", { status: 502 });
      }
    }

    if (CUSTOM_404_PATH.test(url.pathname)) {
      const errorPageUrl = new URL("/404", url);
      const errorPageRequest = new Request(errorPageUrl, {
        method: request.method,
        headers: request.headers,
      });
      const errorPage = await env.ASSETS.fetch(errorPageRequest);
      const headers = new Headers(errorPage.headers);
      headers.set("X-Robots-Tag", "noindex");

      return new Response(errorPage.body, {
        status: 404,
        statusText: "Not Found",
        headers,
      });
    }

    return env.ASSETS.fetch(request);
  },
};
