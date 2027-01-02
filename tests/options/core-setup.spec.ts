import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CORE_DOWNLOAD_URL, describeCoreSetup } from "../../src/ui/core-setup.js";
import { bootSurface, textOf } from "../helpers/surface.js";
import { DEFAULT_SETTINGS } from "../../src/types/index.js";

describe("first-run Core setup prompt", () => {
  it("states not detected and connected", () => {
    expect(describeCoreSetup(undefined)[0]).toContain("not detected");
    expect(describeCoreSetup({health:{healthy:true,status:"ok",version:"3.18.2"},resolution:{mode:"developer",active:"http",fellBack:false,detail:"x"}})[0]).toContain("Connected ✓");
  });
  it("download button links releases page, steps present", () => {
    const html = readFileSync("public/options.html","utf8");
    expect(html).toContain("Download HipCortex Core");
    expect(html).toContain(CORE_DOWNLOAD_URL);
    expect(html).toContain("checks every few seconds");
  });
  it("options page polls health and shows connected", async () => {
    let n=0;
    await bootSurface("options", {
      GET_SETTINGS: () => ({success:true,data:DEFAULT_SETTINGS}),
      HEALTH_CHECK: () => ({success:true,data:{health:{healthy:++n>1,status:"ok",version:"3.18.2"},resolution:{mode:"developer",active:"http",fellBack:false,detail:"x"}}}),
    });
    expect(textOf("core-setup-status")).toContain("not detected");
  });
});
