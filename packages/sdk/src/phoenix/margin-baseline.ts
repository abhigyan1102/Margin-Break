import { computeMargin, type MarginInputsAtTicks } from "./margin-math.js";
import type { PhoenixBtcSnapshot } from "./read.js";
import type { traderState } from "./trader.js";
import { PhoenixReadError, type PhoenixTokenAmount } from "./wire.js";

type TraderState = ReturnType<typeof traderState>;
interface ClosingTraderRead {
  state: TraderState;
  startedAtMs: number;
  readAtMs: number;
}

interface CheckedStressContext {
  readonly inputs: MarginInputsAtTicks;
  readonly traderSlot: bigint;
  readonly traderSlotIndex: number;
  readonly authority: string;
  readonly referenceSlot: bigint;
  readonly oldestStateSlot: bigint;
  readonly oldestPriceSlot: bigint;
  readonly closingTraderSlot: bigint;
  readonly transport: "default" | "caller-provided";
}

const checkedBaselines = new WeakMap<object, CheckedStressContext>();

export function checkedStressContext(
  baseline: object,
): CheckedStressContext | undefined {
  return checkedBaselines.get(baseline);
}

function incoherent(detail: string): never {
  throw new PhoenixReadError("incoherent", "margin baseline", detail);
}

function accountInputs(state: TraderState) {
  const { position, sol, lockedDeposit } = state;
  return [
    state.sequence,
    state.usdcQuoteLots,
    sol.assetIndex,
    sol.decimals,
    sol.balance,
    sol.maxBalance,
    position.sequence,
    position.baseLots,
    position.entryPriceTicks,
    position.virtualQuoteLots,
    position.unsettledFundingQuoteLots,
    position.accumulatedFundingQuoteLots,
    lockedDeposit?.lockedQuoteLots,
    lockedDeposit?.consumedQuoteLots,
    state.pendingEscrowRequests,
  ];
}

function compareCursor(slot: bigint, index: number, trader: TraderState) {
  if (slot === trader.slot) return index - trader.slotIndex;
  return slot < trader.slot ? -1 : 1;
}

function reconcileQuote(
  field: string,
  calculated: bigint,
  reported: PhoenixTokenAmount,
) {
  if (reported.decimals !== 6) {
    throw new PhoenixReadError(
      "unsupported-margin",
      "margin baseline",
      `${field} is not in six-decimal quote lots`,
    );
  }
  if (reported.value !== calculated) {
    throw new PhoenixReadError(
      "margin-mismatch",
      "margin baseline",
      `${field} differs from Phoenix`,
    );
  }
}

export function reconcileMarginBaseline(
  snapshot: PhoenixBtcSnapshot,
  opening: TraderState,
  closing: ClosingTraderRead,
  transport: CheckedStressContext["transport"],
) {
  const {
    evidence,
    btcMarket,
    btcMark,
    collateralRegistry,
    solCollateralIndex,
  } = snapshot;
  const end = closing.state;
  if (compareCursor(end.slot, end.slotIndex, opening) < 0)
    incoherent("trader cursor moved backwards");

  if (evidence.twap.slot <= opening.slot || evidence.twap.slot > end.slot) {
    incoherent(
      "TWAP must come from a later slot than the baseline trader and no later than the closing trader",
    );
  }
  for (const [source, slot, slotIndex] of [
    ["BTC mark response", btcMark.responseSlot, btcMark.responseSlotIndex],
    ["BTC market stats", btcMarket.stats.slot, btcMarket.stats.slotIndex],
  ] as const) {
    if (
      compareCursor(slot, slotIndex, opening) < 0 ||
      compareCursor(slot, slotIndex, end) > 0
    ) {
      incoherent(`${source} cursor outside trader bracket`);
    }
  }
  for (const [source, slot] of [
    ["SOL market response", solCollateralIndex.responseSlot],
    ["collateral registry", collateralRegistry.slot],
  ] as const) {
    if (slot < opening.slot || slot > end.slot)
      incoherent(`${source} slot outside trader bracket`);
  }
  const other = accountInputs(end);
  if (accountInputs(opening).some((value, index) => value !== other[index])) {
    incoherent(
      "account sequence, position sequence or margin inputs changed across the bracket",
    );
  }

  // Positive-SOL production eligibility requires a matched independent live
  // observation. The SOL arithmetic remains exercised in controlled tests.
  if (opening.sol.balance !== 0n) {
    throw new PhoenixReadError(
      "unsupported-margin",
      "margin baseline",
      "positive SOL awaits independent mainnet validation",
    );
  }

  const position = opening.position;
  const inputs = {
    usdcQuoteLots: opening.usdcQuoteLots,
    baseLots: position.baseLots,
    virtualQuoteLots: position.virtualQuoteLots,
    unsettledFundingQuoteLots: position.unsettledFundingQuoteLots,
    btc: {
      tickSize: btcMarket.tickSize,
      baseLotsDecimals: btcMarket.baseLotsDecimals,
      leverageTiers: btcMarket.leverageTiers,
      maintenanceBps: btcMarket.riskFactorsBps.maintenance,
      positivePnlBps: btcMarket.riskFactorsBps.upnl,
    },
    sol: null,
  };
  const margin = computeMargin({ ...inputs, mark: btcMark.usd }, true);

  const reported = opening.phoenixMargin;
  // The reported signed notional binds the independently read BTC mark to
  // the opening account's valuation. Exact equality can hold across slots.
  reconcileQuote(
    "BTC position value",
    margin.signedPositionValueQuoteLots,
    reported.btc.positionValue,
  );
  reconcileQuote(
    "BTC initial margin",
    margin.initialMarginQuoteLots,
    reported.btc.positionInitialMargin,
  );
  reconcileQuote(
    "BTC total initial margin",
    margin.initialMarginQuoteLots,
    reported.btc.initialMargin,
  );
  reconcileQuote(
    "account initial margin",
    margin.initialMarginQuoteLots,
    reported.initialMargin,
  );
  reconcileQuote("BTC limit-order margin", 0n, reported.btc.limitOrderMargin);
  reconcileQuote(
    "BTC maintenance margin",
    margin.maintenanceMarginQuoteLots,
    reported.btc.maintenanceMargin,
  );
  reconcileQuote(
    "account maintenance margin",
    margin.maintenanceMarginQuoteLots,
    reported.maintenanceMargin,
  );
  reconcileQuote(
    "account unrealized PnL",
    margin.unrealizedPnlQuoteLots,
    reported.unrealizedPnl,
  );
  reconcileQuote(
    "account discounted PnL",
    margin.discountedUnrealizedPnlQuoteLots,
    reported.discountedUnrealizedPnl,
  );
  reconcileQuote(
    "account unsettled funding",
    margin.unsettledFundingQuoteLots,
    reported.unsettledFundingOwed,
  );
  reconcileQuote(
    "account accumulated funding",
    position.accumulatedFundingQuoteLots,
    reported.accumulatedFunding,
  );
  reconcileQuote(
    "account effective collateral",
    margin.effectiveCollateralQuoteLots,
    reported.effectiveCollateral,
  );

  const baseline = {
    authority: snapshot.authority,
    traderPdaIndex: snapshot.traderPdaIndex,
    subaccountIndex: snapshot.subaccountIndex,
    quoteDecimals: 6 as const,
    margin,
    evidence: {
      ...evidence,
      kind: "ordered-best-effort" as const,
      reconciledWith: "phoenix-trader-state" as const,
      comparisonToleranceQuoteLots: 0n,
      closingTrader: {
        slot: end.slot,
        slotIndex: end.slotIndex,
        startedAtMs: closing.startedAtMs,
        readAtMs: closing.readAtMs,
      },
    },
  };
  checkedBaselines.set(baseline, {
    inputs: { ...inputs, markTicks: margin.markTicks },
    traderSlot: opening.slot,
    traderSlotIndex: opening.slotIndex,
    authority: snapshot.authority,
    referenceSlot: evidence.reference.slot,
    oldestStateSlot: [
      opening.slot,
      end.slot,
      evidence.twap.slot,
      btcMarket.stats.slot,
      btcMark.responseSlot,
      collateralRegistry.slot,
      solCollateralIndex.responseSlot,
    ].reduce((oldest, slot) => (oldest < slot ? oldest : slot)),
    oldestPriceSlot:
      btcMark.slot < solCollateralIndex.slot
        ? btcMark.slot
        : solCollateralIndex.slot,
    closingTraderSlot: end.slot,
    transport,
  });
  return baseline;
}
