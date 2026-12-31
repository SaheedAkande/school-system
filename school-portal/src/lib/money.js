// Money, done safely. Every amount in this system is a WHOLE NUMBER of the
// smallest unit of a currency (cents, pence, kobo...), never a decimal.
// Why: decimals in JavaScript can be wrong (0.1 + 0.2 is 0.30000000000000004),
// and a school's books must be exactly right.
 
// The biggest amount we accept: 1 trillion smallest units. Far below the
// largest number JavaScript can hold exactly (about 9 quadrillion).
export const MAX_MINOR = 1_000_000_000_000;
 
// How many decimal places a currency has: USD 2, JPY 0, KWD 3
export function exponentOf(currency) {
  return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
}
 
// A currency code is exactly three capital letters that the system knows
export function isValidCurrency(code) {
  if (typeof code !== "string" || !/^[A-Z]{3}$/.test(code)) return false;
  try {
    exponentOf(code);
    return true;
  } catch {
    return false;
  }
}
 
// Is this a sensible AMOUNT: a positive whole number, not absurdly large?
export function isValidAmount(minor) {
  return Number.isSafeInteger(minor) && minor > 0 && minor <= MAX_MINOR;
}
 
// A signed amount for the ledger: whole, not zero, not absurdly large either way
export function isValidSignedAmount(minor) {
  return Number.isSafeInteger(minor) && minor !== 0 && Math.abs(minor) <= MAX_MINOR;
}
 
// 150050 and "USD" -> "$1,500.50"   (for DISPLAY only)
export function formatMoney(minor, currency, locale = "en") {
  const exponent = exponentOf(currency);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(minor / 10 ** exponent);
}
 
// What a person types ("1500.50") -> whole smallest units (150050), or null.
// Done with text, never with decimals. Accepts digits and one optional point.
export function parseMoney(text, currency) {
  if (typeof text !== "string") return null;
  const match = /^(\d{1,15})(?:\.(\d+))?$/.exec(text.trim());
  if (!match) return null;
 
  const exponent = exponentOf(currency);
  const fraction = match[2] ?? "";
  if (fraction.length > exponent) return null; // "1.234" has too many places for USD
 
  const minor = Number(match[1] + fraction.padEnd(exponent, "0"));
  return isValidAmount(minor) ? minor : null;
}
 
// 150050 and "USD" -> "1500.50", for filling an input box. Done with text, not decimals.
export function toInputText(minor, currency) {
  const exponent = exponentOf(currency);
  const digits = String(Math.abs(minor)).padStart(exponent + 1, "0");
  const whole = digits.slice(0, digits.length - exponent);
  const fraction = digits.slice(digits.length - exponent);
  return (minor < 0 ? "-" : "") + whole + (exponent > 0 ? "." + fraction : "");
}