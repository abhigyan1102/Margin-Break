const wholeFormatter = new Intl.NumberFormat("en-US");

export function fixed(
  value: bigint,
  decimals: number,
  minimumDecimals = decimals,
): string {
  const absolute = value < 0n ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const fraction = (absolute % scale)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "")
    .padEnd(minimumDecimals, "0");
  const sign = value < 0n ? "−" : "";
  return (
    sign +
    wholeFormatter.format(absolute / scale) +
    (fraction ? "." + fraction : "")
  );
}

export function quote(lots: bigint, signed = false): string {
  return (signed && lots > 0n ? "+" : "") + fixed(lots, 6);
}

export function bps(value: number): string {
  return fixed(BigInt(value), 2, 0) + "%";
}

export function tickUsd(
  ticks: bigint,
  tickSize: bigint,
  baseLotsDecimals: number,
): string {
  return "$" + fixed(ticks * tickSize * 10n ** BigInt(baseLotsDecimals), 6, 2);
}

export function lotCount(value: bigint): string {
  return fixed(value, 0);
}

/** Display-only rounding to cents, half away from zero; exact lots remain available. */
export function money(lots: bigint): string {
  const absolute = lots < 0n ? -lots : lots;
  if (absolute > 0n && absolute < 10_000n)
    return (lots < 0n ? "−" : "") + "<$0.01";
  const cents = (absolute + 5_000n) / 10_000n;
  return (lots < 0n ? "−" : "") + "$" + fixed(cents, 2);
}
