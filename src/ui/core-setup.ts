import type { HealthReport } from "../types/index.js";

/** No verified public Windows installer asset yet; link releases, never invent asset URL. */
export const CORE_DOWNLOAD_URL = "https://github.com/farmountain/HipCortex/releases";
export const CORE_POLL_MS = 3000;

export function describeCoreSetup(report: HealthReport | undefined): [string, boolean] {
  if (report?.health?.healthy) {
    const v = report.health.version ? ` ${report.health.version}` : "";
    return [`Connected ✓ HipCortex Core${v} is running. You can close this page and allow AI chat sites below.`, true];
  }
  return [
    "HipCortex Core not detected yet. Download and start it, keep this page open — status updates automatically.",
    false,
  ];
}
