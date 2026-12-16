import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vietnamese from "../src/i18n/vi.js";

test("literal translation keys exist and interpolations match", () => {
    for (const directory of ["pages", "components", "i18n"]) {
        for (const file of fs.readdirSync(path.join("src", directory))) {
            if (!/\.(jsx|js)$/.test(file) || file === "vi.js") continue;
            const source = fs.readFileSync(path.join("src", directory, file), "utf8");
            for (const match of source.matchAll(/\bt\(("(?:[^"\\]|\\.)*")\s*[,)]/g)) {
                const key = JSON.parse(match[1]);
                assert.ok(Object.hasOwn(vietnamese, key), `${file}: ${key}`);
            }
        }
    }
    const placeholders = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    for (const [key, value] of Object.entries(vietnamese)) {
        assert.deepEqual(placeholders(value), placeholders(key), key);
    }
});
