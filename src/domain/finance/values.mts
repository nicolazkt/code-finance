import { Decimal } from "decimal.js";
import { z } from "zod";

const limits = {
  money: { integer: 16, scale: 8 },
  quantity: { integer: 18, scale: 12 },
  rate: { integer: 10, scale: 10 },
};

export function decimal(
  input: number | string | null | undefined,
  kind: keyof typeof limits = "money",
) {
  if (input == null) return null;
  const text = String(input);
  if (text.length > 100 || !/^[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text)) {
    throw new Error("invalid-decimal");
  }
  const value = new Decimal(text);
  const { integer, scale } = limits[kind];
  if (
    !value.isFinite() ||
    value.abs().gte("1e" + integer) ||
    value.decimalPlaces() > scale ||
    (typeof input === "number" &&
      (Number.isInteger(input)
        ? !Number.isSafeInteger(input)
        : value.precision() > 15))
  )
    throw new Error("invalid-decimal");
  return value;
}

export function investmentPrincipal(input: number | string | null | undefined) {
  try {
    return decimal(input);
  } catch (error) {
    if (
      typeof input !== "number" ||
      !Number.isFinite(input) ||
      Number.isInteger(input)
    )
      throw error;
    const value = new Decimal(String(input));
    const rounded = value.toDecimalPlaces(
      limits.money.scale,
      Decimal.ROUND_HALF_EVEN,
    );
    // Ignore only a representational float tail at the persisted monetary scale.
    if (
      value.decimalPlaces() <= limits.money.scale ||
      value.minus(rounded).abs().gt(value.abs().times(Number.EPSILON))
    )
      throw error;
    return decimal(rounded.toFixed());
  }
}

export function movementDate(source: string) {
  const day = source.slice(0, 10);
  if (!z.iso.date().safeParse(day).success) throw new Error("invalid-date");
  return new Date(day + "T00:00:00Z");
}

export function civilDate(source: string | null | undefined) {
  return source == null ? null : movementDate(source);
}

export function instant(source: string | null | undefined) {
  if (
    source == null ||
    !z.iso.datetime({ offset: true }).safeParse(source).success
  )
    return null;
  return new Date(source);
}

export function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

const brazilianDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function currentBrazilianDay(now = new Date()) {
  return movementDate(brazilianDay.format(now));
}

export function addDays(day: Date, days: number) {
  const result = new Date(day);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export function forecastPeriod(source: string | null | undefined) {
  if (source == null) return null;
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(source))
    throw new Error("invalid-period");
  return source;
}
