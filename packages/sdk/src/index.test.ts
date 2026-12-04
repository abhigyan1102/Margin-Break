import { describe, expect, it } from "vitest";

import { sdkStage } from "./index.js";

describe("SDK foundation entry point", () => {
  it("does not advertise any unimplemented risk capabilities", () => {
    expect(sdkStage).toBe("foundation");
  });
});
