/**
 * Locale-stable number formatting for the engine scripts and workstation.
 * Indian digit grouping is implemented directly so output does not depend on
 * the host ICU data or default locale.
 */

function groupIndianDigits(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const groups: string[] = [];
  while (rest.length > 2) {
    groups.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest.length > 0) {
    groups.unshift(rest);
  }
  return `${groups.join(",")},${lastThree}`;
}

function normalizeRounded(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatIndianNumber(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  if (!Number.isInteger(decimals) || decimals < 0) {
    throw new RangeError("decimals must be a non-negative integer");
  }
  const rounded = normalizeRounded(value, decimals);
  const absolute = Math.abs(rounded).toFixed(decimals);
  const [integerPart, fractionPart] = absolute.split(".");
  const grouped = groupIndianDigits(integerPart);
  const sign = rounded < 0 ? "-" : "";
  return fractionPart ? `${sign}${grouped}.${fractionPart}` : `${sign}${grouped}`;
}

export function formatInr(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const body = formatIndianNumber(value, decimals);
  return body.startsWith("-") ? `-₹${body.slice(1)}` : `₹${body}`;
}

/** Compact lakh/crore INR display for chart-adjacent UI labels. */
export function formatInrCompact(value: number): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(value);
  if (absolute >= 10000000) {
    return `${sign}₹${(absolute / 10000000).toFixed(2)}Cr`;
  }
  if (absolute >= 100000) {
    return `${sign}₹${(absolute / 100000).toFixed(2)}L`;
  }
  return formatInr(value);
}

export function formatPct(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const rounded = normalizeRounded(value, decimals);
  return `${rounded.toFixed(decimals)}%`;
}

export function formatSignedPct(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const rounded = normalizeRounded(value, decimals);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(decimals)}%`;
}

export function formatUnits(value: number, decimals = 0): string {
  return formatIndianNumber(value, decimals);
}
