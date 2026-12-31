// The rules for money and for the payment provider's signature. No database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_MINOR, exponentOf, formatMoney, isValidAmount, isValidCurrency, isValidSignedAmount, parseMoney, toInputText } from "../src/lib/money.js";
import { createSandboxProvider } from "../src/payments/provider.js";
 
test("currencies have different numbers of decimal places", () => {
  assert.equal(exponentOf("USD"), 2);
  assert.equal(exponentOf("GBP"), 2);
  assert.equal(exponentOf("JPY"), 0);
  assert.equal(exponentOf("KWD"), 3);
});
 
test("a currency code is three capital letters that really exist", () => {
  for (const good of ["USD", "GBP", "EUR", "JPY"]) assert.equal(isValidCurrency(good), true, good);
  for (const bad of ["usd", "US", "USDD", "", "12A", null, undefined, 5]) assert.equal(isValidCurrency(bad), false, String(bad));
});
 
test("whole amounts are shown with the right symbol and places", () => {
  assert.equal(formatMoney(150050, "USD"), "$1,500.50");
  assert.equal(formatMoney(5, "USD"), "$0.05");
  assert.equal(formatMoney(100000, "GBP"), "£1,000.00");
  assert.match(formatMoney(5000, "JPY"), /5,000/);
  assert.match(formatMoney(1500, "KWD"), /1\.500/);
  assert.equal(formatMoney(-500, "USD"), "-$5.00");
});
 
test("what a person types becomes exact whole smallest units", () => {
  assert.equal(parseMoney("1500.50", "USD"), 150050);
  assert.equal(parseMoney("1500", "USD"), 150000);
  assert.equal(parseMoney("0.1", "USD"), 10);
  assert.equal(parseMoney("0.05", "USD"), 5);
  assert.equal(parseMoney(" 12.5 ", "USD"), 1250);
  assert.equal(parseMoney("12", "JPY"), 12);
  assert.equal(parseMoney("1.500", "KWD"), 1500);
});
 
test("anything unclear is refused, never guessed", () => {
  const bad = ["", " ", "abc", "1,500", "1.234", "-5", "+5", "0", "0.00", "1e3", "5.", ".5", "1 000", null, undefined, 5, "99999999999999999"];
  for (const text of bad) assert.equal(parseMoney(text, "USD"), null, String(text));
  assert.equal(parseMoney("12.5", "JPY"), null); // yen have no decimals
});
 
test("decimals would be wrong; whole numbers never are", () => {
  assert.notEqual(0.1 + 0.2, 0.3); // JavaScript decimals: the very problem we avoid
  assert.equal(parseMoney("0.10", "USD") + parseMoney("0.20", "USD"), parseMoney("0.30", "USD"));
  assert.equal(parseMoney("1000.10", "USD") * 3, parseMoney("3000.30", "USD"));
});
 
test("amounts must be whole, positive and not absurdly large", () => {
  for (const good of [1, 150000, MAX_MINOR]) assert.equal(isValidAmount(good), true, String(good));
  for (const bad of [0, -1, 1.5, NaN, Infinity, "100", null, undefined, MAX_MINOR + 1, 2 ** 60]) {
    assert.equal(isValidAmount(bad), false, String(bad));
  }
  assert.equal(parseMoney("10000000000.00", "USD"), MAX_MINOR);
  assert.equal(parseMoney("10000000000.01", "USD"), null);
});
 
test("adjustments may be negative (a discount) but never zero or fractional", () => {
  assert.equal(isValidSignedAmount(-5000), true);
  assert.equal(isValidSignedAmount(5000), true);
  for (const bad of [0, 1.5, "5", null, NaN, MAX_MINOR + 1, -MAX_MINOR - 1]) assert.equal(isValidSignedAmount(bad), false, String(bad));
});
 
test("a payment message is genuine only if its signature matches the exact bytes", () => {
  const provider = createSandboxProvider({ secret: "secret-one" });
  const { rawBody, headers } = provider.buildSignedEvent({ eventId: "e1", outcome: "succeeded", reference: "pay_x", amountMinor: 5000 });
 
  assert.equal(provider.verifyWebhook(rawBody, headers), true);
  assert.equal(provider.verifyWebhook(Buffer.from(rawBody.toString().replace("5000", "1")), headers), false); // tampered
  assert.equal(provider.verifyWebhook(rawBody, {}), false);                                                   // no signature
  assert.equal(provider.verifyWebhook(rawBody, { "x-sandbox-signature": "abc" }), false);                     // wrong length
  assert.equal(provider.verifyWebhook(rawBody, { "x-sandbox-signature": headers["x-sandbox-signature"].replace(/.$/, "0") }), false);
  assert.equal(provider.verifyWebhook(undefined, headers), false);
 
  const other = createSandboxProvider({ secret: "secret-two" });
  assert.equal(other.verifyWebhook(rawBody, headers), false); // signed with a different secret
});
 
test("a payment message is read carefully", () => {
  const provider = createSandboxProvider({ secret: "s" });
  const { rawBody } = provider.buildSignedEvent({ eventId: "e1", outcome: "succeeded", reference: "pay_x", amountMinor: 5000 });
  assert.deepEqual(provider.parseEvent(rawBody), { eventId: "e1", outcome: "succeeded", reference: "pay_x", amountMinor: 5000 });
 
  const failed = provider.buildSignedEvent({ eventId: "e2", outcome: "failed", reference: "pay_y", amountMinor: 1 });
  assert.equal(provider.parseEvent(failed.rawBody).outcome, "failed");
 
  for (const bad of ["not json", "{}", '{"id":"e","type":"payment.refunded","data":{"reference":"r"}}', '{"id":5,"type":"payment.succeeded","data":{"reference":"r"}}']) {
    assert.equal(provider.parseEvent(Buffer.from(bad)), null, bad);
  }
  const noAmount = Buffer.from('{"id":"e","type":"payment.succeeded","data":{"reference":"r","amount":"50"}}');
  assert.equal(provider.parseEvent(noAmount).amountMinor, null); // an amount that is not a whole number is not trusted
});
 
test("an amount can be put back into an input box and read again without any change", () => {
  assert.equal(toInputText(150050, "USD"), "1500.50");
  assert.equal(toInputText(5, "USD"), "0.05");
  assert.equal(toInputText(100, "USD"), "1.00");
  assert.equal(toInputText(5000, "JPY"), "5000");
  assert.equal(toInputText(1500, "KWD"), "1.500");
  assert.equal(toInputText(-250, "USD"), "-2.50");
  for (const [minor, currency] of [[1, "USD"], [99, "USD"], [150050, "USD"], [123456789, "GBP"], [77, "JPY"], [4321, "KWD"]]) {
    assert.equal(parseMoney(toInputText(minor, currency), currency), minor, minor + " " + currency);
  }
});