export type PhoenixErrorCode =
  | "invalid-authority"
  | "trader-absent"
  | "empty-position"
  | "unsupported-account"
  | "unavailable"
  | "invalid-response"
  | "stale"
  | "incoherent"
  | "unsupported-margin"
  | "margin-mismatch";

export class PhoenixReadError extends Error {
  constructor(
    readonly code: PhoenixErrorCode,
    readonly source: string,
    detail: string,
  ) {
    super(`${source}: ${detail}`);
    this.name = "PhoenixReadError";
  }
}

export interface FixedPoint {
  readonly value: bigint;
  readonly decimals: number;
}

export interface PhoenixTokenAmount extends FixedPoint {
  readonly ui: string;
}

export function parseWire(text: string): unknown {
  // Keep the original decimal token before JSON.parse rounds it to binary64.
  const parsed: unknown = JSON.parse(
    text,
    (_key, value: unknown, context?: { source?: string }) => {
      if (typeof value !== "number") return value;
      if (context?.source === undefined)
        throw new Error("JSON numeric source unavailable");
      return context.source;
    },
  );
  return parsed;
}

export function isSolanaAddress(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value))
    return false;

  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let decoded = 0n;
  for (const digit of value)
    decoded = decoded * 58n + BigInt(alphabet.indexOf(digit));

  const leadingZeroes = value.match(/^1*/)?.[0].length ?? 0;
  const bytes = decoded === 0n ? 0 : Math.ceil(decoded.toString(16).length / 2);
  return leadingZeroes + bytes === 32;
}

type WireRecord = Record<string, unknown>;

export class Wire {
  constructor(readonly source: string) {}

  invalid(field: string): never {
    throw new PhoenixReadError(
      "invalid-response",
      this.source,
      `cannot verify ${field}`,
    );
  }

  object(value: unknown, field: string): WireRecord {
    if (typeof value !== "object" || value === null || Array.isArray(value))
      this.invalid(field);
    return value as WireRecord;
  }

  rows(value: unknown, field: string): WireRecord[] {
    if (!Array.isArray(value)) this.invalid(field);
    return value.map((row: unknown) => this.object(row, field));
  }

  integer(value: unknown, field: string): bigint {
    if (typeof value !== "string" || !/^-?(0|[1-9][0-9]{0,39})$/.test(value))
      this.invalid(field);
    return BigInt(value);
  }

  unsigned(value: unknown, field: string): bigint {
    const integer = this.integer(value, field);
    if (integer < 0n) this.invalid(field);
    return integer;
  }

  small(value: unknown, field: string, max: number): number {
    const integer = this.unsigned(value, field);
    if (integer > BigInt(max)) this.invalid(field);
    return Number(integer);
  }

  slot(value: unknown, field = "slot"): bigint {
    const slot = this.unsigned(value, field);
    if (slot === 0n) this.invalid(field);
    return slot;
  }

  decimal(value: unknown, field: string): FixedPoint {
    if (typeof value !== "string" || value.length > 64) this.invalid(field);
    const match =
      /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]{1,2}))?$/.exec(
        value,
      );
    if (!match?.[2]) this.invalid(field);
    const [, sign, whole, fraction = "", exponent = "0"] = match;
    const scale = fraction.length - Number(exponent);
    if (Math.abs(scale) > 30) this.invalid(field);
    return {
      value:
        BigInt(`${sign}${whole}${fraction}`) *
        10n ** BigInt(Math.max(0, -scale)),
      decimals: Math.max(0, scale),
    };
  }

  positiveDecimal(value: unknown, field: string): FixedPoint {
    const parsed = this.decimal(value, field);
    if (parsed.value <= 0n) this.invalid(field);
    return parsed;
  }

  token(value: unknown, field: string): PhoenixTokenAmount {
    const amount = this.object(value, field);
    const raw = this.integer(amount.value, `${field}.value`);
    const decimals = this.small(amount.decimals, `${field}.decimals`, 30);
    const ui = amount.ui;
    if (typeof ui !== "string") this.invalid(`${field}.ui`);
    const display = this.decimal(ui, `${field}.ui`);
    if (
      raw * 10n ** BigInt(display.decimals) !==
      display.value * 10n ** BigInt(decimals)
    ) {
      this.invalid(`${field} value/ui agreement`);
    }
    return { value: raw, decimals, ui };
  }

  tokens<const K extends string>(
    row: WireRecord,
    fields: readonly K[],
  ): Record<K, PhoenixTokenAmount> {
    const result = {} as Record<K, PhoenixTokenAmount>;
    for (const field of fields) result[field] = this.token(row[field], field);
    return result;
  }
}
