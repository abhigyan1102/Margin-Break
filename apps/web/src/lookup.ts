import {
  PhoenixReadError,
  readPhoenixBtcTraderObservation,
  type PhoenixBtcTraderObservation,
} from "@marginbreak/sdk";
import { publicRead } from "./public-read.js";

export interface LookupNotice {
  readonly title: string;
  readonly detail: string;
  readonly invalid?: true;
}

export type LookupOutcome =
  | {
      readonly kind: "observed";
      readonly snapshot: PhoenixBtcTraderObservation;
    }
  | { readonly kind: "error"; readonly notice: LookupNotice };

export function lookupNotice(error: unknown, online: boolean): LookupNotice {
  const code = error instanceof PhoenixReadError ? error.code : "unavailable";
  switch (code) {
    case "invalid-authority":
      return {
        title: "Invalid public address",
        detail: "Enter a base58-encoded, 32-byte Solana address.",
        invalid: true,
      };
    case "trader-absent":
      return {
        title: "Phoenix account absent",
        detail:
          "Phoenix did not return a default cross-margin account for this address.",
      };
    case "empty-position":
      return {
        title: "No open cross-margin position",
        detail: "Try an address with an open BTC position on Phoenix.",
      };
    case "unsupported-account":
      return {
        title: "Account outside supported scope",
        detail:
          "This lookup supports a single BTC cross-margin position with USDC or SOL and no open orders or triggers.",
      };
    case "stale":
      return {
        title: "Phoenix data is stale",
        detail:
          error instanceof PhoenixReadError && error.source === "TWAP"
            ? "The TWAP source slot is too old for account stress. You can still inspect the separate observation above."
            : "Wait for fresh source data and try again.",
      };
    case "incoherent":
    case "margin-mismatch":
      return {
        title: "Numerical baseline unavailable",
        detail: "Phoenix’s trader, order and price reads did not reconcile.",
      };
    case "unsupported-margin":
      return {
        title: "Numerical baseline unsupported",
        detail:
          "The SDK could not establish eligibility for these margin inputs.",
      };
    case "invalid-response":
      return {
        title: "Phoenix response could not be verified",
        detail: "Required data was missing or unreadable. Try again later.",
      };
    default:
      return online
        ? {
            title: "Phoenix service unavailable",
            detail:
              "The network or data service did not complete the request. Try again.",
          }
        : {
            title: "You’re offline",
            detail: "Reconnect and try the lookup again.",
          };
  }
}

export async function observeWallet(
  address: string,
  online: () => boolean,
  read = (authority: string) =>
    readPhoenixBtcTraderObservation(authority, { fetch: publicRead }),
): Promise<LookupOutcome> {
  const authority = address.trim();
  if (!authority) {
    return {
      kind: "error",
      notice: {
        title: "Enter a public address",
        detail: "A Solana address is required for lookup.",
        invalid: true,
      },
    };
  }
  try {
    return { kind: "observed", snapshot: await read(authority) };
  } catch (error) {
    return { kind: "error", notice: lookupNotice(error, online()) };
  }
}

export function canCheckNumerical(snapshot: PhoenixBtcTraderObservation) {
  return snapshot.account.sol.value === 0n;
}
