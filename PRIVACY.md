# Privacy Policy — HipCortex Memory (CortexBridge)

Last updated: 18 December 2026

HipCortex Memory is a Chrome extension that captures AI chat conversations you
authorize and delivers them to a HipCortex Core running on your own machine.
This policy describes exactly what the extension handles and where it goes.

## What the extension accesses

- **Conversation text on AI sites you authorize.** The extension can read
  conversations on ChatGPT, Claude, Gemini, Grok and DeepSeek only after you
  grant it access to that site. It reads no other websites.
- **Text you explicitly select**, when you use the "quick-add selected text as
  memory" action.
- **Your extension settings** (local Core address, actor name, capture and
  injection toggles).

## Where your data goes

- Captured conversations are sent **only to your own HipCortex Core**: either
  over HTTP to a loopback address on your machine (`127.0.0.1` / `localhost`),
  or through a native-messaging host (`com.hipcortex.bridge`) that you install
  yourself on your machine.
- The developer operates **no servers** for this extension. There is no cloud
  service, no analytics, no telemetry, and no tracking.
- If you manually configure a non-loopback Core address, the extension requires
  you to confirm that host by name and shows a persistent warning banner.
  Data then goes only to the address you configured.
- Your data is **never sold, rented, or shared** with third parties. It is used
  solely for the extension's single purpose: delivering your authorized
  conversations to your local HipCortex Core for private memory, search, and
  reuse that you select.

## Local storage

- A **bounded local cache** (at most 500 records) of conversations your Core
  has acknowledged is kept in the browser so search works when the Core is
  stopped. You can clear this cache at any time from the extension; clearing
  it does not delete anything in your Core.
- Captures your Core has not yet acknowledged are kept in a local delivery
  queue and retried; they are never silently discarded. You can export or
  clear the queue from the extension.
- Settings are stored in Chrome's extension storage. Conversation content is
  never placed in synced storage.

## Context placement

Placing a saved record into an AI chat composer is off by default. When you
enable it, only a record you select is placed, verbatim, and the extension
never submits the message for you.

## Permissions

- `storage` — settings, delivery queue, bounded local cache.
- `contextMenus` — the "quick-add selected text" right-click entry.
- `activeTab` — capture/placement actions on the tab you invoke them on.
- `sidePanel` — memory search and record selection interface.
- `scripting` — capture/placement logic on AI sites you authorize.
- `nativeMessaging` — optional delivery to your locally installed host.
- `alarms` — periodic retry of unacknowledged deliveries.
- Host access to `127.0.0.1:3030` / `localhost:3030` — your local Core only.
- Optional host access to the AI sites above — granted per-site by you.

## Your control

- Grant or revoke site access at any time in Chrome's extension settings.
- Turn auto-capture or context placement off in the extension options.
- Clear the local cache or delivery queue from the extension.
- Uninstalling the extension removes its local storage; data already delivered
  to your HipCortex Core remains under your control on your machine.

## Changes

If this policy changes, the updated version will be published at the same URL
with a new "last updated" date.

## Contact

farmountain@gmail.com
