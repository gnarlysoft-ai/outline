import type { Node } from "prosemirror-model";
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
  TextSelection,
} from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import {
  clampHtmlLiveHeight,
  getHtmlLiveHeight,
  HTML_LIVE_FRAME_PATH,
  HTML_LIVE_LANGUAGE,
  isHtmlLive,
} from "../lib/htmlLive";

/** Wait after the last keystroke before the page is loaded again. */
const RELOAD_DELAY_MS = 600;

/** The source takes no room while the page is shown. */
const HIDDEN_STYLE = "height: 0; margin: 0; overflow: hidden;";
const EDITING_STYLE = "max-height: 60vh; overflow: auto;";

const pluginKey = new PluginKey<HtmlLiveState>("html-live");

interface HtmlLiveState {
  /** One frame for each live HTML block, in document order. */
  frames: HtmlLiveFrame[];
  /** Position of the block whose source is open, if any. */
  editingPos: number | undefined;
  decorations: DecorationSet;
}

/**
 * The live page of one block. The HTML is never put in the wiki's own page: it
 * is posted to an empty page that runs in a sandbox without allow-same-origin,
 * so it has no access to the wiki, its cookies or its API.
 */
class HtmlLiveFrame {
  private static lastId = 0;

  readonly key = `html-live-${++HtmlLiveFrame.lastId}`;
  source = "";

  private dom?: HTMLElement;
  private iframe?: HTMLIFrameElement;
  private button?: HTMLButtonElement;
  private handle?: HTMLElement;
  private height = 0;
  private isEditing = false;
  private reloadTimer?: ReturnType<typeof setTimeout>;

  /** Show the given block. The page only reloads when its source changed. */
  update(node: Node, isEditing: boolean) {
    const sourceChanged = this.source !== node.textContent;
    this.source = node.textContent;
    this.height = getHtmlLiveHeight(node.attrs.language);
    this.isEditing = isEditing;
    this.sync();

    if (sourceChanged && this.iframe) {
      clearTimeout(this.reloadTimer);
      this.reloadTimer = setTimeout(() => {
        if (this.iframe) {
          this.iframe.src = HTML_LIVE_FRAME_PATH;
        }
      }, RELOAD_DELAY_MS);
    }
  }

  /** Build the DOM of the widget. */
  render = (view: EditorView, getPos: () => number | undefined) => {
    const dom = document.createElement("div");
    dom.className = "html-live";
    dom.contentEditable = "false";
    dom.style.cssText = "position: relative; margin: 0.75em 0; line-height: 0;";

    const iframe = document.createElement("iframe");
    iframe.title = "Live HTML";
    // Never add allow-same-origin: the page would get the reader's session.
    iframe.setAttribute("sandbox", "allow-scripts");
    iframe.referrerPolicy = "no-referrer";
    iframe.loading = "lazy";
    iframe.src = HTML_LIVE_FRAME_PATH;
    iframe.style.cssText =
      "display: block; width: 100%; border: 0; border-radius: 6px;";
    dom.appendChild(iframe);

    this.dom = dom;
    this.iframe = iframe;
    this.renderControls(dom, view, getPos);
    this.setEditable(view.editable);
    window.addEventListener("message", this.handleMessage);
    this.sync();
    return dom;
  };

  /** Show the controls only to people who can edit the document right now. */
  setEditable(isEditable: boolean) {
    for (const control of [this.button, this.handle]) {
      if (control) {
        control.style.display = isEditable ? "" : "none";
      }
    }
  }

  /** Clean up, unless the block moved and its new DOM was already drawn. */
  destroy = (dom: globalThis.Node) => {
    if (dom !== this.dom) {
      return;
    }
    clearTimeout(this.reloadTimer);
    window.removeEventListener("message", this.handleMessage);
    this.dom = this.iframe = this.button = this.handle = undefined;
  };

  /** Send the HTML once the empty page says it is ready. */
  private handleMessage = (event: MessageEvent) => {
    const target = this.iframe?.contentWindow;
    if (
      target &&
      event.source === target &&
      event.data?.type === "html-live-ready"
    ) {
      // A sandboxed page has no origin to name, so the target must be "*".
      target.postMessage({ html: this.source }, "*");
    }
  };

  private sync() {
    if (this.iframe) {
      this.iframe.style.height = `${this.height}px`;
    }
    if (this.button) {
      this.button.textContent = this.isEditing ? "Done" : "Edit HTML";
    }
  }

  /** Add the edit button and the handle to drag the height. */
  private renderControls(
    dom: HTMLElement,
    view: EditorView,
    getPos: () => number | undefined
  ) {
    // The widget sits right after its block.
    const getBlock = () => {
      const end = getPos();
      const node =
        end === undefined ? null : view.state.doc.resolve(end).nodeBefore;
      return end !== undefined && node && isHtmlLive(node)
        ? { node, pos: end - node.nodeSize }
        : undefined;
    };

    const button = document.createElement("button");
    button.type = "button";
    // Just above the frame, so it never covers a button of the page itself.
    button.style.cssText =
      "position: absolute; bottom: 100%; right: 0; z-index: 1; padding: 4px 8px; font-size: 12px; line-height: 16px; border: 1px solid rgba(128, 128, 128, 0.5); border-radius: 4px; background: #fff; color: #111; cursor: pointer; opacity: 0; transition: opacity 150ms;";
    const show = () => (button.style.opacity = "1");
    const hide = () => (button.style.opacity = "0");
    dom.addEventListener("mouseenter", show);
    dom.addEventListener("mouseleave", hide);
    button.addEventListener("focus", show);
    button.addEventListener("blur", hide);
    button.addEventListener("click", () => {
      const block = getBlock();
      if (!block) {
        return;
      }
      const { tr } = view.state;
      view.dispatch(
        this.isEditing
          ? tr.setSelection(NodeSelection.create(tr.doc, block.pos))
          : tr
              .setSelection(TextSelection.create(tr.doc, block.pos + 1))
              .setMeta(pluginKey, { edit: true })
      );
      view.focus();
    });

    const handle = document.createElement("div");
    handle.title = "Drag to change the height";
    handle.style.cssText =
      "position: absolute; left: 0; right: 0; bottom: -4px; height: 8px; cursor: ns-resize; touch-action: none;";
    handle.addEventListener("pointerdown", (down) => {
      const { iframe } = this;
      if (!iframe) {
        return;
      }
      down.preventDefault();
      handle.setPointerCapture(down.pointerId);
      const startHeight = this.height;
      const move = (event: PointerEvent) => {
        this.height = clampHtmlLiveHeight(
          startHeight + event.clientY - down.clientY
        );
        this.sync();
      };
      const stop = (event: PointerEvent) => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", stop);
        handle.removeEventListener("pointercancel", stop);
        const block = getBlock();
        if (
          event.type === "pointerup" &&
          block &&
          this.height !== startHeight
        ) {
          view.dispatch(
            view.state.tr.setNodeMarkup(block.pos, undefined, {
              ...block.node.attrs,
              language: `${HTML_LIVE_LANGUAGE}-${this.height}`,
            })
          );
        } else {
          this.height = startHeight;
          this.sync();
        }
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", stop);
      handle.addEventListener("pointercancel", stop);
    });

    dom.append(button, handle);
    this.button = button;
    this.handle = handle;
  }
}

/** Position of the live HTML block the text cursor is in, if any. */
function getCursorBlock(state: EditorState) {
  const { $from, $to } = state.selection;
  return $from.sameParent($to) && isHtmlLive($from.parent)
    ? { pos: $from.before(), node: $from.parent }
    : undefined;
}

function createState(
  state: EditorState,
  previous: HtmlLiveFrame[],
  editingPos: number | undefined
): HtmlLiveState {
  const blocks: { node: Node; pos: number }[] = [];
  state.doc.descendants((node, pos) => {
    if (isHtmlLive(node)) {
      blocks.push({ node, pos });
    }
    return !node.isTextblock;
  });

  // Keep the frame of a block that only moved, so its page does not reload.
  const unused = new Set(previous);
  const matches = blocks.map(({ node }) => {
    const match = [...unused].find((f) => f.source === node.textContent);
    if (match) {
      unused.delete(match);
    }
    return match;
  });

  const frames: HtmlLiveFrame[] = [];
  const decorations: Decoration[] = [];
  blocks.forEach(({ node, pos }, index) => {
    let frame = matches[index];
    if (!frame) {
      // The source changed: reuse the frame that was at this place.
      const sameIndex = previous[index];
      frame =
        sameIndex && unused.delete(sameIndex) ? sameIndex : new HtmlLiveFrame();
    }

    const isEditing = pos === editingPos;
    const end = pos + node.nodeSize;
    frame.update(node, isEditing);
    frames.push(frame);
    decorations.push(
      Decoration.node(pos, end, {
        style: isEditing ? EDITING_STYLE : HIDDEN_STYLE,
      }),
      Decoration.widget(end, frame.render, {
        key: frame.key,
        side: -10,
        ignoreSelection: true,
        stopEvent: () => true,
        destroy: frame.destroy,
      })
    );
  });

  return {
    frames,
    editingPos,
    decorations: DecorationSet.create(state.doc, decorations),
  };
}

/**
 * Plugin that shows code blocks with the "html-live" language as live pages.
 *
 * @returns the ProseMirror plugin.
 */
export default function HtmlLive() {
  return new Plugin<HtmlLiveState>({
    key: pluginKey,
    state: {
      init: (_config, state) => createState(state, [], undefined),
      apply: (tr, previous, _oldState, state) => {
        if (!tr.docChanged && !tr.selectionSet) {
          return previous;
        }

        // The source stays open for as long as the cursor is in it. An empty
        // block has no page to show, so it opens by itself.
        const block = getCursorBlock(state);
        const isEditing =
          block &&
          (tr.getMeta(pluginKey)?.edit ||
            previous.editingPos !== undefined ||
            !block.node.textContent);
        const editingPos = isEditing ? block.pos : undefined;

        return tr.docChanged || editingPos !== previous.editingPos
          ? createState(state, previous.frames, editingPos)
          : previous;
      },
    },
    // The cursor can't go into hidden source, select the whole block instead.
    appendTransaction: (_transactions, _oldState, state) => {
      const block = getCursorBlock(state);
      return block && pluginKey.getState(state)?.editingPos !== block.pos
        ? state.tr.setSelection(NodeSelection.create(state.doc, block.pos))
        : null;
    },
    // The editor opens read-only and becomes editable once it is connected.
    view: () => ({
      update: (view) => {
        for (const frame of pluginKey.getState(view.state)?.frames ?? []) {
          frame.setEditable(view.editable);
        }
      },
    }),
    props: {
      // Without this, Backspace right below a block would pull the text into the
      // hidden source, and so would Delete right above it. Select the block.
      handleKeyDown: (view, event) => {
        const { selection, doc } = view.state;
        const isBackspace = event.key === "Backspace";
        if (
          (!isBackspace && event.key !== "Delete") ||
          !(selection instanceof TextSelection) ||
          !selection.$cursor ||
          isHtmlLive(selection.$cursor.parent)
        ) {
          return false;
        }

        const { $cursor } = selection;
        const isAtEdge = isBackspace
          ? $cursor.parentOffset === 0
          : $cursor.parentOffset === $cursor.parent.content.size;
        const pos = isBackspace ? $cursor.before() : $cursor.after();
        const { nodeBefore, nodeAfter } = doc.resolve(pos);
        const block = isBackspace ? nodeBefore : nodeAfter;
        if (!isAtEdge || !block || !isHtmlLive(block)) {
          return false;
        }

        view.dispatch(
          view.state.tr.setSelection(
            NodeSelection.create(doc, isBackspace ? pos - block.nodeSize : pos)
          )
        );
        return true;
      },
      decorations: (state) => pluginKey.getState(state)?.decorations,
    },
  });
}
