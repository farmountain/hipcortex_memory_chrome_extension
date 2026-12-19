/**
 * The Native Messaging transport — Consumer Mode.
 *
 * The host this speaks to is `host/bridge-host.mjs` in this repository, and `npm run install:host`
 * registers it with the browser. §9 of `docs/PROTOCOL.md` no longer calls the capture envelope
 * assumed: `tests/host/end-to-end.spec.ts` executes it — a real frame on stdin, answered by a real
 * frame on stdout, against a real HTTP core. What no spec can prove is that **Chrome itself**
 * connects to a registered host; that needs a loaded extension in a real browser and is recorded
 * as the one leg still unrun.
 *
 * Two consequences of talking to a host the user installs are built in:
 *
 * 1. `chrome.runtime.lastError` is read after **every** host interaction, because Chrome reports a
 *    missing host there rather than by throwing.
 * 2. The acknowledgement rule is not re-implemented here — `interpretAcknowledgement` is shared
 *    with the HTTP transport. If a host answers with a different envelope, the correction is one
 *    place, and the failure mode is "the entry stays unacknowledged" rather than a silent drop.
 */

import type { HealthStatus, MemoryRecord, SearchResult } from "../../types/index.js";
import type { TransportMode } from "../../types/index.js";
import { interpretAcknowledgement } from "./acknowledge.js";
import { ADD_MEMORY_PATH, toAddBody } from "./endpoints.js";
import { TransportError, messageOf } from "./types.js";
import type {
  SearchOptions,
  SendResult,
  StructuredQueryOptions,
  Transport,
  TransportName,
  TransportResolution,
} from "./types.js";

/** The host registered by `npm run install:host`, and implemented by `host/bridge-host.mjs`. */
export const NATIVE_HOST = "com.hipcortex.bridge";

/**
 * The host's side-effect-free health probe.
 *
 * It exists because `connectNative` returning a port proves only that the host is *installed*. A
 * probe that stops there reports "healthy" while the core is stopped, and reports one
 * undifferentiated failure to a user who never installed anything (G9.1). The host answers this
 * from `GET /health`, so asking costs the core nothing and writes no record.
 */
const HOST_HEALTH_REQUEST = { type: "health" } as const;

/** What the host reports about the core in reply to `HOST_HEALTH_REQUEST`. */
interface HostHealthReply {
  readonly healthy?: boolean;
  readonly core_url?: string;
  readonly detail?: string;
}

const RESPONSE_TIMEOUT_MS = 10000;

class NativeTimeout extends Error {}

/**
 * Chrome's refusal to launch a host that does not name the calling extension.
 *
 * `connectNative` reports this as an ordinary failure — a thrown error, or `lastError` after a port
 * that was never granted — with no error code of any kind, so the message is the only signal there
 * is. The match is deliberately narrow: treating *every* failure as this one would rebuild the
 * conflation the `host-forbidden` state exists to end, and a host that is merely uninstalled says
 * "not found", which must not match here.
 */
const FORBIDDEN_HOST_PATTERN = /forbidden|not allowed|access to the specified native messaging host/i;

function isForbidden(message: string): boolean {
  return FORBIDDEN_HOST_PATTERN.test(message);
}

type OpenResult =
  | { readonly ok: true; readonly port: chrome.runtime.Port }
  | { readonly ok: false; readonly detail: string; readonly forbidden: boolean };

type RoundTrip =
  | { readonly ok: true; readonly response: unknown }
  | {
      readonly ok: false;
      readonly reason: "HOST_UNAVAILABLE" | "TIMEOUT";
      readonly detail: string;
      readonly forbidden: boolean;
    };

export class NativeTransport implements Transport {
  readonly name: TransportName = "native";
  readonly mode: TransportMode;
  private readonly responseTimeoutMs: number;

  /**
   * `responseTimeoutMs` is injectable so the timeout path can be exercised without a ten-second
   * wait. It is not a configuration knob: nothing outside a spec should set it.
   */
  constructor(mode: TransportMode = "consumer", responseTimeoutMs = RESPONSE_TIMEOUT_MS) {
    this.mode = mode;
    this.responseTimeoutMs = responseTimeoutMs;
  }

  private open(): OpenResult {
    let port: chrome.runtime.Port | undefined;
    try {
      port = chrome.runtime.connectNative(NATIVE_HOST);
    } catch (error) {
      const reason = messageOf(error);
      return { ok: false, detail: `${NATIVE_HOST}: ${reason}`, forbidden: isForbidden(reason) };
    }

    const lastError = chrome.runtime.lastError;
    if (lastError) {
      // Chrome also refuses here, rather than by throwing, which is the path a store-installed build
      // takes when the host's `allowed_origins` names a different extension ID. Reading the message
      // is the only way to tell that refusal from "no such host", and they are opposite problems.
      const reason = lastError.message ?? "host not available";
      return { ok: false, detail: `${NATIVE_HOST}: ${reason}`, forbidden: isForbidden(reason) };
    }
    if (!port) {
      return { ok: false, detail: `${NATIVE_HOST}: connectNative returned no port`, forbidden: false };
    }
    return { ok: true, port };
  }

  /**
   * `existingPort` lets the health probe reuse the port it already opened rather than opening a
   * second one; every other caller opens its own.
   */
  private async roundTrip(payload: unknown, existingPort?: chrome.runtime.Port): Promise<RoundTrip> {
    const opened: OpenResult = existingPort ? { ok: true, port: existingPort } : this.open();
    if (!opened.ok) {
      return {
        ok: false,
        reason: "HOST_UNAVAILABLE",
        detail: opened.detail,
        forbidden: opened.forbidden,
      };
    }

    const { port } = opened;
    try {
      const response = await new Promise<unknown>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new NativeTimeout("timed out waiting for the host")),
          this.responseTimeoutMs
        );
        port.onMessage.addListener((message: unknown) => {
          clearTimeout(timer);
          resolve(message);
        });
        port.onDisconnect.addListener(() => {
          clearTimeout(timer);
          const lastError = chrome.runtime.lastError;
          reject(new Error(lastError?.message ?? "the host disconnected without replying"));
        });
        port.postMessage(payload);
      });
      return { ok: true, response };
    } catch (error) {
      const reason = messageOf(error);
      return {
        ok: false,
        reason: error instanceof NativeTimeout ? "TIMEOUT" : "HOST_UNAVAILABLE",
        detail: `${NATIVE_HOST}: ${reason}`,
        // A forbidden host disconnects rather than answering, so the refusal arrives here as the
        // disconnect reason. It is the same refusal `open()` can catch, one tick later.
        forbidden: isForbidden(reason),
      };
    } finally {
      // Always release the port: an MV3 worker is terminated at any time, and a port left open
      // keeps the host process alive.
      try {
        port.disconnect();
      } catch {
        // Already gone.
      }
    }
  }

  async health(): Promise<HealthStatus> {
    const opened = this.open();
    if (!opened.ok) {
      /**
       * Chrome refused the host. Both ways it can say so arrive here — an error thrown by
       * `connectNative`, or `lastError` set on a port that was never granted — and both mean the host
       * process was **never started**. That is not "installed but not running", and it is not "nothing
       * is installed" either: the registration exists and is being rejected. It is its own state, with
       * its own action, and reporting it as either neighbour sends the user somewhere that cannot help
       * (G9.1, G9.2).
       */
      if (opened.forbidden) {
        return {
          status: `${opened.detail} — Chrome refused the host, so it was never started`,
          service: NATIVE_HOST,
          healthy: false,
          connection: "host-forbidden",
        };
      }
      // No host is registered with this browser. This is the state of every user who has installed
      // the extension and nothing else, and it is not reachable by checking whether anything is
      // running — there is no process on the other end at all (G9.1).
      return {
        status: "not installed",
        service: NATIVE_HOST,
        healthy: false,
        connection: "host-not-registered",
      };
    }

    // The host is registered. That is all `connectNative` proved: it says nothing about whether the
    // core is up, and reporting the first as the second is the dead end G9.1 closes.
    const outcome = await this.roundTrip(HOST_HEALTH_REQUEST, opened.port);
    const reply = outcome.ok ? (outcome.response as HostHealthReply | undefined) : undefined;

    if (outcome.ok && reply?.healthy === true) {
      return {
        status: "connected",
        service: reply.core_url ? `${NATIVE_HOST} → ${reply.core_url}` : NATIVE_HOST,
        healthy: true,
        connection: "healthy",
      };
    }

    // The host is registered and did not report a healthy core. Before calling that "installed but
    // not running", rule out the one refusal that looks identical and is not: a host Chrome declined
    // to launch answers nothing at all, so without this branch the whole `host-forbidden` state would
    // be re-absorbed into its neighbour the moment the refusal arrived on the disconnect instead of
    // the connect.
    if (!outcome.ok && outcome.forbidden) {
      return {
        status: `${outcome.detail} — Chrome refused the host, so it was never started`,
        service: NATIVE_HOST,
        healthy: false,
        connection: "host-forbidden",
      };
    }

    // Either it answered with the core's own failure, or it answered nothing at all — both are
    // "installed but not running", and the detail distinguishes them so a host that predates this
    // probe is diagnosable rather than silently indistinguishable (G9.1).
    const detail = outcome.ok
      ? (reply?.detail ?? "the host did not report the core as healthy")
      : `${outcome.detail} — the host is registered but did not answer a health probe`;

    return { status: detail, service: NATIVE_HOST, healthy: false, connection: "core-unreachable" };
  }

  async resolve(): Promise<TransportResolution> {
    const probe = await this.health();

    // Each state names the action that ends it. The not-installed state is the one the old wording
    // got wrong: it advised checking that HipCortex was running to a user who had never installed
    // it, which is advice with no possible outcome (G9.2). The forbidden state repeated that mistake
    // in the other direction — it told a user to start a core whose host had never been launched, and
    // the only thing that ends it is re-registering the host against the ID actually loaded.
    const detail = probe.healthy
      ? `${NATIVE_HOST} reachable; captures are delivered over Native Messaging`
      : probe.connection === "host-not-registered"
        ? `${NATIVE_HOST} is not registered with this browser, so Consumer Mode has no host to talk to. Install HipCortex Core first (https://github.com/farmountain/HipCortex), then run "npm run install:host" in the extension's repository, then reload the extension. Consumer Mode does not fall back to HTTP.`
        : probe.connection === "host-forbidden"
          ? `${NATIVE_HOST} is registered, but it does not allow this extension's ID, so Chrome refused to start it — restarting the core cannot change that. Install HipCortex Core first (https://github.com/farmountain/HipCortex), then run "npm run install:host" again from the build you have loaded, so that "allowed_origins" names the ID shown at chrome://extensions. Loading from dist/ and installing from the Chrome Web Store produce different IDs, and the host can only allow the ones it is told. Consumer Mode does not fall back to HTTP.`
          : `${NATIVE_HOST} is registered, but its core is not answering. Start HipCortex — or install it, if it was never installed. Consumer Mode does not fall back to HTTP.`;

    return { mode: this.mode, active: "native", fellBack: false, detail };
  }

  async addMemory(record: MemoryRecord): Promise<SendResult> {
    const outcome = await this.roundTrip(toAddBody(record));
    if (!outcome.ok) {
      // Both members of `outcome.reason` are about the pipe, not the record: the host was absent, or
      // it did not answer in time. The record has not been judged by anything, so it is transient and
      // there is no runtime reason to carry.
      return {
        acknowledged: false,
        transport: this.name,
        reason: outcome.reason,
        detail: outcome.detail,
        kind: "transient",
        refusalReason: null,
      };
    }
    return interpretAcknowledgement(outcome.response, this.name, NATIVE_HOST);
  }

  /** Retrieval is not part of the native envelope, and guessed messages are not sent. */
  async search(_query: string, _options?: SearchOptions): Promise<SearchResult> {
    throw new TransportError(
      `Native Messaging is not defined for retrieval (docs/PROTOCOL.md §9); ${ADD_MEMORY_PATH} over loopback HTTP is the read path`,
      "UNSUPPORTED_TRANSPORT",
      NATIVE_HOST
    );
  }

  async queryStructured(_options?: StructuredQueryOptions): Promise<SearchResult> {
    throw new TransportError(
      `Native Messaging is not defined for retrieval (docs/PROTOCOL.md §9); ${ADD_MEMORY_PATH} over loopback HTTP is the read path`,
      "UNSUPPORTED_TRANSPORT",
      NATIVE_HOST
    );
  }
}
