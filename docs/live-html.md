# Live HTML blocks

A Live HTML block shows an interactive HTML page inside a document. The page is
stored in the document itself, as a normal code block with a special language.

## Use it

- **In the editor:** type `/html` and pick **Live HTML**. Paste one full HTML
  file. Hover the page and press **Edit HTML** to change it. Drag the bottom
  edge to change the height.
- **Through the API or Markdown:** use a fenced code block. The number is the
  height in pixels (80 to 5000, 480 when left out).

  ````markdown
  ```html-live-1000
  <!doctype html>
  <h1>Hello</h1>
  <script>document.body.append("I run")</script>
  ```
  ````

- If the HTML contains ``` itself, use a longer fence (four backticks).
- Turn on **Full width** in the document menu for wide pages.

## What a page can and can't do

Pages run in `<iframe sandbox="allow-scripts">`, **without** `allow-same-origin`.

| Can | Can't |
| --- | --- |
| Run its own inline scripts and styles | Read the wiki, its cookies or the reader's session |
| Use images and fonts inside the file (`data:`) | Call the wiki's API, or fetch from or post to another site |
| | Use `localStorage`, open popups, submit forms, or open a link to another site |

The document's history shows the page, not which lines of its HTML changed. The
page does not load when a public share is itself embedded on another website.

Only people who can edit a document can add a page, so trust it as you trust them:
a hostile page can still show a fake form, and send data out through WebRTC.

Never add `allow-same-origin`: with it, any person who can edit a document could
act as every person who reads it.

## Put it back after updating Outline

The change is small. Most of it is in files that upstream does not have:

| File | What |
| --- | --- |
| `shared/editor/lib/htmlLive.ts` | Language name, height |
| `shared/editor/extensions/HtmlLive.ts` | The block in the editor |
| `server/routes/htmlLive.ts` | The empty page the HTML runs in, with its own CSP |
| `shared/editor/lib/htmlLive.test.ts`, `server/routes/htmlLive.test.ts` | Tests |

Lines added to upstream files, the only places that can conflict:

| File | Line |
| --- | --- |
| `server/services/web.ts` | `app.use(htmlLive.routes())`, before the CSRF and CSP middleware |
| `shared/editor/nodes/CodeFence.ts` | `HtmlLive()` in the plugin list |
| `shared/editor/lib/code.ts` | The "Live HTML" language |
| `app/editor/menus/block.tsx` | The "Live HTML" menu item |

1. On a new branch: `git fetch upstream --tags`, then `git merge vX.Y.Z`.
2. If one of the four files conflicts, keep both sides.
3. Run `yarn tsc`, `yarn test:shared htmlLive` and `yarn test:server htmlLive`.
4. Start it and check: a page plays, **Edit HTML** and the height handle work,
   and from inside the frame `document.cookie` and `fetch("/api/auth.info")` fail.

If the change is ever missing, nothing is lost: people see the HTML as code.

## Before any Outline update

New versions change the database when they start, and the **old version can't run
on the updated database**. So never let old and new servers run together: stop
the old ones first, copy the database, then start the new ones. Going back means
the old image **and** the copied database.
