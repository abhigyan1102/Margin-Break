import { describe, expect, it, vi } from "vitest";
import { createPublicRead } from "./public-read.js";

describe("browser public read transport", () => {
  it("sends only the slot request to PublicNode and strips credentials", async () => {
    const transport = vi.fn().mockResolvedValue(new Response());
    const read = createPublicRead(transport);
    const body = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getSlot",
      params: [{ commitment: "processed" }],
    });
    await read("https://api.mainnet-beta.solana.com", {
      method: "POST",
      headers: { Authorization: "unused" },
      body,
    });
    expect(transport).toHaveBeenCalledWith(
      "https://solana-rpc.publicnode.com",
      expect.objectContaining({
        body,
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
      }),
    );
    await read(
      "https://perp-api.phoenix.trade/v1/trader/state/11111111111111111111111111111111?traderPdaIndex=0",
      { method: "GET", headers: { Authorization: "unused" } },
    );
    expect(transport).toHaveBeenLastCalledWith(
      expect.stringContaining(
        "https://perp-api.phoenix.trade/v1/trader/state/",
      ),
      expect.objectContaining({ method: "GET", credentials: "omit" }),
    );
    expect(transport.mock.lastCall?.[1]).not.toHaveProperty("headers");
  });

  it("rejects transaction paths and unknown destinations before network access", async () => {
    const transport = vi.fn();
    const read = createPublicRead(transport);
    await expect(
      read("https://api.mainnet-beta.solana.com", {
        method: "POST",
        body: '{"jsonrpc":"2.0","method":"sendTransaction","id":1}',
      }),
    ).rejects.toThrow("Unsupported public read");
    await expect(
      read("https://perp-api.phoenix.trade/v1/ix/swap", { method: "POST" }),
    ).rejects.toThrow("Unsupported public read");
    await expect(
      read("https://example.com", { method: "GET" }),
    ).rejects.toThrow("Unsupported public read");
    expect(transport).not.toHaveBeenCalled();
  });
});
