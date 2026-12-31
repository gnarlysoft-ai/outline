import type { Node } from "prosemirror-model";
import { isCode } from "./isCode";

/** Language of a code block that is shown as a live HTML page. */
export const HTML_LIVE_LANGUAGE = "html-live";

/** Path of the empty, sandboxed page the HTML is written into. */
export const HTML_LIVE_FRAME_PATH = "/embeds/html-live";

const DEFAULT_HEIGHT = 480;
const MIN_HEIGHT = 80;
const MAX_HEIGHT = 5000;

// The height is part of the language ("html-live-640") because the language is
// the only attribute that survives Markdown, the API and copy and paste.
const languageRegex = new RegExp(`^${HTML_LIVE_LANGUAGE}(?:-(\\d+))?$`);

/**
 * Checks whether a language marks a live HTML block, with or without a height.
 *
 * @param language - the language attribute of a code block.
 * @returns true if the language is a live HTML language.
 */
export function isHtmlLiveLanguage(language: string | null | undefined) {
  return languageRegex.test(language ?? "");
}

/**
 * Checks whether a node is a live HTML block.
 *
 * @param node - the node to check.
 * @returns true if the node is a code block with a live HTML language.
 */
export function isHtmlLive(node: Node) {
  return isCode(node) && isHtmlLiveLanguage(node.attrs.language);
}

/**
 * Keeps a height within the allowed range.
 *
 * @param height - the wanted height in pixels.
 * @returns the closest allowed height.
 */
export function clampHtmlLiveHeight(height: number) {
  return Math.round(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height)));
}

/**
 * Reads the height of a live HTML block from its language.
 *
 * @param language - the language attribute of the block.
 * @returns the height in pixels.
 */
export function getHtmlLiveHeight(language: string) {
  const height = languageRegex.exec(language)?.[1];
  return height ? clampHtmlLiveHeight(Number(height)) : DEFAULT_HEIGHT;
}
