/**
 * The Grok adapter.
 *
 * The ladders are hypotheses about a page nobody in this repository controls; the specs prove the
 * failure mode rather than the selectors. Grok's conversation surface shares its rendering with the
 * social client it grew out of, which is why the message-text rungs name a markdown container and a
 * bubble class rather than a test id: bubble classes have outlived test ids on that surface.
 *
 * As in every adapter, `roleSignal` is the least-evidenced slot: this extractor only accepts a role
 * attribute or a short text token, so the rungs below are an explicit hypothesis whose failure mode
 * is `NO_ROLE_SIGNAL` rather than a plausible wrong capture.
 */

import { extractConversation } from "../extract.js";
import type { ExtractInput, ExtractResult, ProviderAdapter } from "./types.js";

/** Hosts that serve the Grok conversation surface. */
export const GROK_HOSTS = ["grok.com"] as const;

/**
 * A conversation URL path: `/c/<id>`, and `/chat/<id>` which this adapter declared before the app
 * moved conversations under the shorter segment.
 *
 * Both remain accepted because both are a conversation-id-bearing path: dropping `/chat/` would
 * refuse a URL this adapter already claimed, and the cost of accepting it is a page shape that
 * fails extraction loudly rather than one that captures something wrong. What is *not* accepted is a
 * path with no id at all — the bare host is the composer with no conversation open, and `/chat`
 * alone is the same page, so claiming either would fire the adapter on every visit and fail
 * extraction each time.
 *
 * The `/c/` shape was added after a real URL from the app was checked against this predicate and
 * refused. The declared `/chat/` shape had been asserted only against fixtures built from the same
 * belief as the pattern, so the two agreed with each other and neither had been compared to the
 * page. The case below is the comparison.
 */
const CONVERSATION_PATH = /^\/(?:c|chat)\/[^/]+/;

function isGrokHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return GROK_HOSTS.some((known) => host === known || host.endsWith(`.${known}`));
}

export const grokAdapter: ProviderAdapter = {
  id: "grok",
  displayName: "Grok",
  // 1.1.0: the URL predicate changed to claim `/c/<id>`, which is the shape the app serves now, so
  // a capture stamped 1.0.0 came from an adapter that refused that page rather than one that read it.
  adapterVersion: "1.2.0",
  verifiedAt: "2026-12-18",

  /**
   * The app shell and the composer, checked before any message text is read — so a page that is
   * still booting fails as an unrecognised shape rather than yielding an empty conversation.
   */
  landmarks: ['main, [data-testid="chat-transcript-scroller"]', "textarea"],

  ladders: {
    conversationRoot: ['div[data-testid="conversation"]', '[data-testid="chat-transcript-scroller"]', "main"],
    turnContainer: ['div[data-testid="conversation-turn"]', "[data-turn]", '[data-testid="user-message"], [data-testid="assistant-message"]'],
    // A response arrives as rendered markdown; a user turn is carried by its bubble. Two rungs, so
    // `rungs.messageText` reports the deepest rung any turn in the conversation needed.
    messageText: [".response-content-markdown", ".message-bubble", "[data-response-markdown]", "[data-bubble-text]"],
    roleSignal: ["[data-message-author-role]", "[data-author-role]", '[data-testid="user-message"], [data-testid="assistant-message"]'],
  },

  matches(url: string): boolean {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return false;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    return isGrokHost(parsed.hostname) && CONVERSATION_PATH.test(parsed.pathname);
  },

  extract(input: ExtractInput): ExtractResult {
    return extractConversation(grokAdapter, input);
  },
};
