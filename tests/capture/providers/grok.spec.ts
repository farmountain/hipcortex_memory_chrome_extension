/**
 * Grok adapter specs (task 7.3).
 *
 * The contract — identity, URL matching, extraction, ladder rungs, typed failures, purity — is
 * written once in `tests/helpers/adapter-contract.ts` and run here against Grok. This file is only
 * the description of *this* adapter, so the four provider specs cannot drift apart.
 */

import { describe, expect, it } from "vitest";

import { describeAdapterContract } from "../../helpers/adapter-contract.js";
import { GROK_HOSTS, grokAdapter } from "../../../src/capture/providers/grok.js";

/**
 * The conversation URL is the shape a real conversation has, not one chosen to fit the pattern.
 *
 * It was `/chat/redacted-conversation` while the pattern accepted only `/chat/`, so the fixture and
 * the predicate were built from the same belief and the contract passed without either being
 * compared to the app. A real URL is `/c/<id>`, and using that shape here is what makes the
 * contract's URL cases able to contradict the pattern.
 */
const CONVERSATION_URL = "https://grok.com/c/redacted-conversation";

describeAdapterContract({
  adapter: grokAdapter,
  hosts: GROK_HOSTS,
  conversationUrl: CONVERSATION_URL,
  conversationPath: "/c/redacted-conversation",
  canonicalRungs: { conversationRoot: 0, turnContainer: 0, messageText: 1, roleSignal: 0 },
  deepRootRung: 2,
  extraCases: [
    {
      fixture: "conversation-2026-12.html",
      expected: { conversationRoot: 1, turnContainer: 2, messageText: 3, roleSignal: 2 },
    },
    {
      fixture: "rung-messageText-2.html",
      expected: { conversationRoot: 1, turnContainer: 2, messageText: 2, roleSignal: 2 },
    },
  ],
  nonMatchingUrls: [
    "https://example.com/c/redacted-conversation",
    "https://notgrok.com/c/redacted-conversation",
    "https://grok.com.evil.example/c/redacted-conversation",
  ],
});

describe("Grok conversation URL shapes", () => {
  it("claims both the path the app serves now and the one declared before it moved", () => {
    expect(grokAdapter.matches(CONVERSATION_URL)).toBe(true);
    expect(grokAdapter.matches("https://grok.com/chat/redacted-conversation")).toBe(true);
  });

  it("ignores a query string, which a real conversation URL carries", () => {
    // The reported URL arrived with a `rid` parameter. Whatever that is for, it is not part of the
    // path that identifies the conversation, and reading it would make the predicate reject the page
    // it had just accepted.
    expect(grokAdapter.matches(`${CONVERSATION_URL}?rid=redacted-request-id`)).toBe(true);
  });

  it("does not claim the segment without an id", () => {
    // `/chat` with no id is the composer, the same page the bare host is. Claiming it would fire the
    // adapter on every visit to the app's home screen and fail extraction each time.
    expect(grokAdapter.matches("https://grok.com/")).toBe(false);
    expect(grokAdapter.matches("https://grok.com/c")).toBe(false);
    expect(grokAdapter.matches("https://grok.com/c/")).toBe(false);
    expect(grokAdapter.matches("https://grok.com/chat")).toBe(false);
    expect(grokAdapter.matches("https://grok.com/chat/")).toBe(false);
  });
});
