import { reconcileMarginBaseline } from "./margin-baseline.js";
import {
  btcMark,
  btcMarket,
  collateralRegistry,
  solCollateralIndex,
} from "./market.js";
import { traderState, twapSlot } from "./trader.js";
import { isSolanaAddress, parseWire, PhoenixReadError, Wire } from "./wire.js";

const phoenixOrigin = "https://perp-api.phoenix.trade";
const solanaRpc = "https://api.mainnet-beta.solana.com";
const readTimeoutMs = 5_000;
export const maxStateAgeSlots = 64n;
export const maxMarkAgeSlots = 32n;

// One processed RPC node can trail the Phoenix reader briefly.
const maxAheadSlots = 8n;

export interface PhoenixReadOptions {
  /** Defaults to the runtime fetch. A custom transport must honor the request's abort signal. */
  readonly fetch?: typeof globalThis.fetch;
}

async function read(
  fetcher: typeof globalThis.fetch,
  url: string,
  source: string,
  request: RequestInit = {},
  missingTrader = false,
) {
  const startedAtMs = Date.now();
  let body: string;
  try {
    const response = await fetcher(url, {
      method: "GET",
      ...request,
      signal: AbortSignal.timeout(readTimeoutMs),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    if (missingTrader && response.status === 404) {
      throw new PhoenixReadError(
        "trader-absent",
        source,
        "trader snapshot absent (HTTP 404)",
      );
    }
    if (!response.ok)
      throw new PhoenixReadError(
        "unavailable",
        source,
        `HTTP ${response.status}`,
      );
    body = await response.text();
  } catch (error) {
    if (error instanceof PhoenixReadError) throw error;
    throw new PhoenixReadError(
      "unavailable",
      source,
      "request or response body failed",
    );
  }
  const readAtMs = Date.now();
  try {
    return { value: parseWire(body), timing: { startedAtMs, readAtMs } };
  } catch {
    throw new PhoenixReadError(
      "invalid-response",
      source,
      "could not decode lossless JSON",
    );
  }
}

function assertFresh(
  slot: bigint,
  reference: bigint,
  maxAge: bigint,
  source: string,
) {
  if (slot > reference + maxAheadSlots || reference - slot > maxAge) {
    throw new PhoenixReadError(
      "stale",
      source,
      "source slot outside accepted mainnet slot window",
    );
  }
}

function traderEndpoint(authority: string) {
  if (!isSolanaAddress(authority)) {
    throw new PhoenixReadError(
      "invalid-authority",
      "authority",
      "expected a base58-encoded 32-byte Solana address",
    );
  }
  return `${phoenixOrigin}/v1/trader/state/${authority}?traderPdaIndex=0`;
}

async function readSlotReference(fetcher: typeof globalThis.fetch) {
  // getSlot uses a JSON-RPC POST envelope. The method only reads chain state.
  const reference = await read(fetcher, solanaRpc, "Solana getSlot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getSlot",
      params: [{ commitment: "processed" }],
    }),
  });
  const rpc = new Wire("Solana getSlot");
  const response = rpc.object(reference.value, "JSON-RPC response");
  if (response.error !== undefined) {
    throw new PhoenixReadError(
      "unavailable",
      rpc.source,
      "RPC returned an error",
    );
  }
  if (response.jsonrpc !== "2.0" || response.id !== "1")
    rpc.invalid("JSON-RPC response identity");
  return {
    ...reference.timing,
    slot: rpc.slot(response.result, "getSlot result"),
    commitment: "processed" as const,
  };
}

/** Reads Phoenix-reported account fields without constructing numerical margin inputs. */
export async function readPhoenixBtcTraderObservation(
  authority: string,
  options: PhoenixReadOptions = {},
) {
  const url = traderEndpoint(authority);
  const fetcher = options.fetch ?? globalThis.fetch;
  const trader = await read(fetcher, url, "trader", {}, true);
  const state = traderState(trader.value, authority, "trader");
  if (state.sol.decimals !== 9) {
    throw new PhoenixReadError(
      "invalid-response",
      "trader",
      "expected native SOL precision",
    );
  }
  const reference = await readSlotReference(fetcher);
  assertFresh(state.slot, reference.slot, maxStateAgeSlots, "trader");
  return {
    authority,
    account: {
      position: state.position,
      usdc: { value: state.usdcQuoteLots, decimals: 6 as const },
      sol: { value: state.sol.balance, decimals: state.sol.decimals },
      phoenixMargin: state.phoenixMargin,
    },
    evidence: {
      kind: "phoenix-reported" as const,
      trader: {
        ...trader.timing,
        slot: state.slot,
        slotIndex: state.slotIndex,
      },
      reference,
    },
  };
}

async function readSnapshot(
  authority: string,
  options: PhoenixReadOptions,
  bracket: boolean,
) {
  const traderUrl = traderEndpoint(authority);
  const fetcher = options.fetch ?? globalThis.fetch;
  const trader = await read(fetcher, traderUrl, "trader", {}, true);
  const state = traderState(trader.value, authority, "trader");

  const [market, mark, registry, sol, twap] = await Promise.all([
    read(fetcher, `${phoenixOrigin}/v1/view/exchange/market/BTC`, "BTC market"),
    read(fetcher, `${phoenixOrigin}/v1/market/BTC/mark-price`, "BTC mark"),
    read(
      fetcher,
      `${phoenixOrigin}/v1/collateral/assets`,
      "collateral registry",
    ),
    read(
      fetcher,
      `${phoenixOrigin}/v1/view/market/SOL`,
      "SOL collateral index",
    ),
    read(
      fetcher,
      `${phoenixOrigin}/v1/trader/${authority}/twap?traderPdaIndex=0`,
      "TWAP",
    ),
  ]);
  const marketData = btcMarket(market.value, "BTC market");
  const markData = btcMark(mark.value, "BTC mark");
  const registryData = collateralRegistry(
    registry.value,
    "collateral registry",
  );
  const solIndex = solCollateralIndex(sol.value, "SOL collateral index");
  const orderSlot = twapSlot(twap.value, authority, "TWAP");

  if (
    state.sol.assetIndex !== registryData.sol.assetIndex ||
    state.sol.decimals !== registryData.sol.decimals ||
    solIndex.perpAssetIndex !== registryData.sol.perpAssetIndex
  ) {
    throw new PhoenixReadError(
      "invalid-response",
      "collateral registry",
      "SOL balance, registry and pricing market disagree",
    );
  }

  const closing = bracket
    ? await read(fetcher, traderUrl, "closing trader", {}, true)
    : null;
  const closingTrader =
    closing === null
      ? null
      : {
          state: traderState(closing.value, authority, "closing trader"),
          ...closing.timing,
        };

  const reference = await readSlotReference(fetcher);
  const referenceSlot = reference.slot;

  assertFresh(state.slot, referenceSlot, maxStateAgeSlots, "trader");
  assertFresh(orderSlot, referenceSlot, maxStateAgeSlots, "TWAP");
  assertFresh(
    marketData.stats.slot,
    referenceSlot,
    maxStateAgeSlots,
    "BTC market stats",
  );
  assertFresh(
    registryData.slot,
    referenceSlot,
    maxStateAgeSlots,
    "collateral registry",
  );
  assertFresh(markData.slot, referenceSlot, maxMarkAgeSlots, "BTC mark");
  assertFresh(
    markData.responseSlot,
    referenceSlot,
    maxStateAgeSlots,
    "BTC mark response",
  );
  assertFresh(
    solIndex.slot,
    referenceSlot,
    maxMarkAgeSlots,
    "SOL collateral index",
  );
  assertFresh(
    solIndex.responseSlot,
    referenceSlot,
    maxStateAgeSlots,
    "SOL market response",
  );

  const snapshot = {
    authority,
    traderPdaIndex: 0 as const,
    subaccountIndex: 0 as const,
    marginMode: "cross" as const,
    account: {
      sequence: state.sequence,
      position: state.position,
      usdc: {
        value: state.usdcQuoteLots,
        decimals: registryData.usdc.decimals,
      },
      sol: {
        value: state.sol.balance,
        decimals: state.sol.decimals,
        maxBalance: state.sol.maxBalance,
      },
      lockedDeposit: state.lockedDeposit,
      pendingEscrowRequests: state.pendingEscrowRequests,
      phoenixMargin: state.phoenixMargin,
    },
    btcMarket: marketData,
    btcMark: markData,
    collateralRegistry: registryData,
    solCollateralIndex: solIndex,
    evidence: {
      atomic: false as const,
      exactParity: false as const,
      trader: {
        ...trader.timing,
        slot: state.slot,
        slotIndex: state.slotIndex,
      },
      twap: { ...twap.timing, slot: orderSlot },
      btcMarket: market.timing,
      btcMark: mark.timing,
      collateralRegistry: registry.timing,
      solCollateralIndex: sol.timing,
      reference,
    },
  };
  if (closingTrader !== null)
    assertFresh(
      closingTrader.state.slot,
      referenceSlot,
      maxStateAgeSlots,
      "closing trader",
    );
  return { snapshot, opening: state, closing: closingTrader };
}

/** Reads current public mainnet evidence for an index-zero BTC cross-margin account. */
export async function readPhoenixBtcSnapshot(
  authority: string,
  options: PhoenixReadOptions = {},
) {
  return (await readSnapshot(authority, options, false)).snapshot;
}

/** Reconciles a supported account using ordered, independently read Phoenix evidence. */
export async function readPhoenixBtcMarginBaseline(
  authority: string,
  options: PhoenixReadOptions = {},
) {
  const { snapshot, opening, closing } = await readSnapshot(
    authority,
    options,
    true,
  );
  if (closing === null)
    throw new PhoenixReadError(
      "incoherent",
      "margin baseline",
      "closing trader read absent",
    );
  return reconcileMarginBaseline(
    snapshot,
    opening,
    closing,
    options.fetch === undefined ? "default" : "caller-provided",
  );
}

export type PhoenixBtcMarginBaseline = Awaited<
  ReturnType<typeof readPhoenixBtcMarginBaseline>
>;

export type PhoenixBtcSnapshot = Awaited<
  ReturnType<typeof readPhoenixBtcSnapshot>
>;

export type PhoenixBtcTraderObservation = Awaited<
  ReturnType<typeof readPhoenixBtcTraderObservation>
>;
