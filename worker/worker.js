// Static marketing site + POST /api/lead (signups forwarded to the GravCap back office) + live content from the
// back office Website editor.
//   GET / and /index.html  index.html with the owners' edits applied (text, photos, hidden sections, live events).
//                          Edits come from the back office's public read-only endpoint over the BACKOFFICE service
//                          binding, cached 5 seconds per isolate. If the back office can't be reached, the last good
//                          copy is used, and if there is none the baked-in page is served unchanged.
//   GET /cms/img/<id>      a photo uploaded in the editor (immutable; proxied so it's same-origin).
const BO = "https://gravcap-backoffice.gravcapbrewing.workers.dev";
const TTL_MS = 5000;
const TIMEOUT_MS = 1500;
let memo = { at: 0, data: null };

export async function getContent(env, now = Date.now()) {
  if (now - memo.at < TTL_MS) return memo.data;
  if (!env.BACKOFFICE) return null;
  try {
    const res = await Promise.race([
      env.BACKOFFICE.fetch(new Request(`${BO}/api/public/website/content`)),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), TIMEOUT_MS))
    ]);
    if (!res.ok) throw new Error(`status ${res.status}`);
    const d = await res.json();
    if (!d || d.v !== 1) throw new Error("bad payload");
    memo = { at: now, data: d };
  } catch (e) {
    console.warn("cms content unavailable, using", memo.data ? "last good copy" : "baked-in page", String(e && e.message || e));
    memo = { at: now - TTL_MS + 1000, data: memo.data }; // retry in about a second
  }
  return memo.data;
}
export function _resetContentCache() { memo = { at: 0, data: null }; }

export function applyContent(res, c) {
  const texts = c.texts || {}, imgs = c.imgs || {}, hidden = new Set(c.hidden || []), feeds = c.feeds || {}, head = c.head || {};
  let rw = new HTMLRewriter()
    .on("[data-sec]", { element(el) { if (hidden.has(el.getAttribute("data-sec"))) el.remove(); } })
    .on("[data-k]", {
      element(el) {
        const k = el.getAttribute("data-k");
        if (el.tagName === "img") {
          const im = imgs[k];
          if (!im) return;
          if (im.src) { el.setAttribute("src", im.src); el.removeAttribute("srcset"); }
          if (typeof im.alt === "string") el.setAttribute("alt", im.alt);
          return;
        }
        if (typeof texts[k] !== "string") return;
        el.setInnerContent(texts[k], { html: true });
        if (el.hasAttribute("data-count")) {
          const n = texts[k].replace(/<[^>]*>/g, "").trim();
          if (/^\d+$/.test(n)) el.setAttribute("data-count", n); else el.removeAttribute("data-count");
        }
      }
    })
    .on('[data-feed="weekly"]', { element(el) { if (feeds.weekly) el.setInnerContent(feeds.weekly, { html: true }); } })
    .on('[data-feed="upcoming"] ul', { element(el) { if (feeds.upcoming) el.setInnerContent(feeds.upcoming, { html: true }); } })
    .on('[data-feed="events-note"]', { element(el) { if (feeds.note && typeof texts[el.getAttribute("data-k")] !== "string") el.setInnerContent(feeds.note, { html: true }); } })
    .on("title", { element(el) { if (head.title) el.setInnerContent(head.title); } })
    .on('meta[name="description"], meta[property="og:description"]', { element(el) { if (head.desc) el.setAttribute("content", head.desc); } });
  for (const id of hidden) {
    if (/^[a-z0-9-]+$/.test(id)) rw = rw.on(`#menu a[href="#${id}"]`, { element(el) { el.remove(); } });
  }
  return rw.transform(res);
}

async function page(request, env) {
  // Ask for the full file every time (no 304s), so a browser never keeps an out-of-date edited page.
  const h = new Headers(request.headers); h.delete("if-none-match"); h.delete("if-modified-since");
  const res = await env.ASSETS.fetch(new Request(request.url, { method: "GET", headers: h }));
  if (res.status !== 200 || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  const c = await getContent(env);
  const out = c ? applyContent(res, c) : res;
  const r = new Response(out.body, out);
  r.headers.delete("etag"); r.headers.delete("last-modified");
  r.headers.set("cache-control", "no-cache");
  return r;
}

async function image(id, env) {
  if (!/^[a-f0-9]{16,64}$/.test(id) || !env.BACKOFFICE) return new Response("Not found", { status: 404 });
  try {
    const res = await env.BACKOFFICE.fetch(new Request(`${BO}/api/public/website/img/${id}`));
    if (!res.ok) return new Response("Not found", { status: 404 });
    return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") || "image/webp", "cache-control": "public, max-age=31536000, immutable" } });
  } catch { return new Response("Unavailable", { status: 503 }); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/index.html") return page(request, env);
    const m = url.pathname.match(/^\/cms\/img\/([^/]+?)(?:\.\w+)?$/);
    if (m) return image(m[1], env);
    if (url.pathname !== "/api/lead") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (!env.BACKOFFICE) return json({ error: "Signups aren't available right now." }, 503);
    let b;
    try { b = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
    const res = await env.BACKOFFICE.fetch(new Request(`${BO}/api/public/website/signup`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": request.headers.get("cf-connecting-ip") || ""
      },
      body: JSON.stringify(b)
    }));
    return new Response(res.body, { status: res.status, headers: { "content-type": res.headers.get("content-type") || "application/json" } });
  }
};
function json(obj, status) {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
}
