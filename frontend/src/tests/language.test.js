import test from "node:test";
import assert from "node:assert/strict";

const storage = new Map();
globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
};
globalThis.document = { documentElement: {} };

const { setLanguage, getLanguage, t, subscribeLanguage } = await import("../src/i18n/language.js");
const { formatMoney } = await import("../src/utils/money.js");

test("changing language changes formatting without changing the amount or currency", () => {
    let updates = 0;
    const unsubscribe = subscribeLanguage(() => updates++);
    setLanguage("vi");
    assert.equal(document.documentElement.lang, "vi");
    assert.equal(t("You owe {amount}", { amount: formatMoney(1234.56, "THB") }), "Bạn còn phải trả 1.234,56 THB");
    setLanguage("en");
    assert.equal(t("You owe {amount}", { amount: formatMoney(1234.56, "THB") }), "You owe 1,234.56 THB");
    assert.equal(getLanguage(), "en");
    assert.equal(updates, 2);
    unsubscribe();
});
