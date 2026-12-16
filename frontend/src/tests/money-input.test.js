import test from "node:test";
import assert from "node:assert/strict";
import { digitsToAmount, inputFractionDigits, parsePastedAmount } from "../src/utils/moneyInput.js";

test("USD and THB count the last two typed digits as minor units", () => {
    assert.equal(digitsToAmount("2356", inputFractionDigits("USD")), "23.56");
    assert.equal(digitsToAmount("235600", inputFractionDigits("THB")), "2356.00");
    assert.equal(digitsToAmount("1", 2), "0.01");
});

test("VND and JPY accept whole units", () => {
    assert.equal(digitsToAmount("150000", inputFractionDigits("VND")), "150000");
    assert.equal(digitsToAmount("2356", inputFractionDigits("JPY")), "2356");
});

test("pasting a formatted amount preserves its value", () => {
    assert.equal(parsePastedAmount("23,56", "vi-VN", 2), "23.56");
    assert.equal(parsePastedAmount("1.234,56", "vi-VN", 2), "1234.56");
    assert.equal(parsePastedAmount("1,234.56", "en-US", 2), "1234.56");
    assert.equal(parsePastedAmount("150.000", "vi-VN", 0), "150000");
    assert.equal(parsePastedAmount("1,234", "vi-VN", 2), null);
    assert.equal(parsePastedAmount("150.000,50", "vi-VN", 0), null);
});

test("empty and oversized amounts are handled before formatting", () => {
    assert.equal(digitsToAmount("", 2), "");
    assert.equal(digitsToAmount("1234567890123456", 2), null);
});

test("pasting from a displayed price accepts the matching currency", () => {
    assert.equal(parsePastedAmount("$23.56", "en-US", 2, "USD"), "23.56");
    assert.equal(parsePastedAmount("23,56 USD", "vi-VN", 2, "USD"), "23.56");
    assert.equal(parsePastedAmount("150.000 ₫", "vi-VN", 0, "VND"), "150000");
    assert.equal(parsePastedAmount("150.000 VND", "vi-VN", 2, "USD"), null);
});
