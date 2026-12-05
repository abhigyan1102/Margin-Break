import {
  PhoenixReadError,
  type PhoenixBtcTraderObservation,
} from "@marginbreak/sdk";
import { describe, expect, it, vi } from "vitest";
import { canCheckNumerical, lookupNotice, observeWallet } from "./lookup.js";

describe("read-only wallet lookup", () => {
  it("reports empty and malformed input with field validation", async () => {
    const read = vi.fn();
    expect(await observeWallet("  ", () => true, read)).toMatchObject({
      kind: "error",
      notice: { title: "Enter a public address", invalid: true },
    });
    expect(read).not.toHaveBeenCalled();
    expect(
      lookupNotice(
        new PhoenixReadError(
          "invalid-authority",
          "authority",
          "unsafe-details",
        ),
        true,
      ),
    ).toMatchObject({
      title: "Invalid public address",
      invalid: true,
    });
  });

  it.each([
    ["trader-absent", true, "Phoenix account absent"],
    ["empty-position", true, "No open cross-margin position"],
    ["unsupported-account", true, "Account outside supported scope"],
    ["stale", true, "Phoenix data is stale"],
    ["unavailable", false, "You’re offline"],
    ["unavailable", true, "Phoenix service unavailable"],
    ["incoherent", true, "Numerical baseline unavailable"],
    ["invalid-response", true, "Phoenix response could not be verified"],
  ] as const)(
    "classifies %s without exposing raw errors",
    async (code, online, title) => {
      const read = vi
        .fn()
        .mockRejectedValue(
          new PhoenixReadError(code, "source", "unsafe-details"),
        );
      const result = await observeWallet("public", () => online, read);
      expect(result).toMatchObject({ kind: "error", notice: { title } });
      expect(JSON.stringify(result)).not.toContain("unsafe-details");
    },
  );

  it("keeps a successful observation distinct from a numerical check and gates funded SOL", async () => {
    const funded = {
      account: { sol: { value: 1n } },
    } as PhoenixBtcTraderObservation;
    const unfunded = {
      account: { sol: { value: 0n } },
    } as PhoenixBtcTraderObservation;
    const read = vi.fn().mockResolvedValue(funded);
    const result = await observeWallet(" public ", () => true, read);
    expect(read).toHaveBeenCalledWith("public");
    expect(result).toEqual({ kind: "observed", snapshot: funded });
    expect(canCheckNumerical(funded)).toBe(false);
    expect(canCheckNumerical(unfunded)).toBe(true);
  });
});
