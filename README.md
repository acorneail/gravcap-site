# GravCap Brewing website

Public website for GravCap Brewing. Static files live in `site/`. A Cloudflare Worker (`worker/worker.js`, `wrangler.jsonc`) serves the assets and accepts `POST /api/lead`, then forwards signups to the back office.

**Live site:** https://gravcap-site.gravcapbrewing.workers.dev

## Tech

Vanilla HTML, CSS, and JavaScript plus a Cloudflare Worker. Serve locally with `cd site && python3 -m http.server 8765`.

Built with Grok Bot.
