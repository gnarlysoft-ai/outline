import Router from "@koa/router";
import { HTML_LIVE_FRAME_PATH } from "@shared/editor/lib/htmlLive";

/**
 * Policy of the page that live HTML blocks run in. The sandbox directive takes
 * the page's origin away even when it is opened outside of the editor. Scripts
 * must be in the HTML itself, and pages can't fetch from or post to a server. This
 * is not a wall against a hostile editor: browsers still allow WebRTC in here.
 * "frame-src 'none'" also stops the HTML, which runs in a frame of this page, from
 * leaving for another site and taking what the reader typed with it.
 */
const POLICY = [
  "sandbox allow-scripts",
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

/**
 * Links like href="#part" would try to load the outer address in this frame, so
 * they are turned into a jump inside the page. Added after the page's own HTML.
 */
const LINK_FIX = `<script>
  addEventListener("click", (event) => {
    const link = event.target.closest?.('a[href^="#"]');
    if (link && !event.defaultPrevented) {
      event.preventDefault();
      location.hash = link.getAttribute("href");
    }
  });
</script>`;

/** Asks the wiki for the HTML, then shows it in a second locked frame. */
const PAGE = `<!doctype html>
<meta charset="utf-8">
<style>
  html, body { height: 100%; margin: 0; overflow: hidden; }
  iframe { display: block; width: 100%; height: 100%; border: 0; }
</style>
<body>
<script>
  addEventListener("message", (event) => {
    if (
      event.source === parent &&
      event.origin === location.origin &&
      typeof event.data?.html === "string"
    ) {
      const page = document.createElement("iframe");
      page.title = "Live HTML";
      page.setAttribute("sandbox", "allow-scripts");
      page.srcdoc = event.data.html + ${JSON.stringify(LINK_FIX).replace("</", "<\\/")};
      document.body.replaceChildren(page);
    }
  });
  parent.postMessage({ type: "html-live-ready" }, "*");
</script>`;

const router = new Router();

router.get(HTML_LIVE_FRAME_PATH, (ctx) => {
  ctx.set("Content-Security-Policy", POLICY);
  ctx.set("Referrer-Policy", "no-referrer");
  ctx.type = "html";
  ctx.body = PAGE;
});

export default router;
