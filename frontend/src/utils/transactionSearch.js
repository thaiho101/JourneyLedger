import { formatAmount } from "./money.js";

function normalize(value) {
    return String(value ?? "").toLowerCase().normalize("NFD")
        .replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

function tokenize(value) {
    return normalize(value).match(/\d+(?:[.,]\d+)*|[\p{L}\p{N}]+/gu) ?? [];
}

export function indexTransactions(transactions, locale) {
    return transactions.map((transaction) => {
        const words = tokenize(transaction.description);
        if (transaction.currency) words.push(normalize(transaction.currency));
        const amount = Number(transaction.amount);
        const amounts = new Set();
        if (transaction.amount != null && Number.isFinite(amount)) {
            const displayed = formatAmount(amount, transaction.currency, locale);
            amounts.add(displayed.replace(/\s/g, ""));
            amounts.add(String(amount));
            amounts.add(amount.toFixed(2));
            if (Number.isInteger(amount)) amounts.add(formatAmount(amount, "VND", locale));
        }
        return { transaction, words, amounts, description: tokenize(transaction.description).join(" ") };
    });
}

// Allows one insertion, deletion, substitution, or adjacent transposition.
function oneEditAway(first, second) {
    if (Math.abs(first.length - second.length) > 1) return false;
    if (first.length > second.length) return oneEditAway(second, first);
    let start = 0;
    while (start < first.length && first[start] === second[start]) start++;
    if (first.length < second.length) return first.slice(start) === second.slice(start + 1);
    if (first.slice(start + 1) === second.slice(start + 1)) return true;
    return first[start] === second[start + 1] && first[start + 1] === second[start]
        && first.slice(start + 2) === second.slice(start + 2);
}

function scoreTerm(entry, term, fuzzy) {
    if (entry.amounts.has(term) || entry.words.includes(term)) return 3;
    if (entry.words.some((word) => word.startsWith(term))
        || [...entry.amounts].some((amount) => amount.startsWith(term))) return 2;
    if (term.length > 1 && entry.words.some((word) => word.includes(term))) return 1;
    if (fuzzy && term.length >= 4 && /^\p{L}+$/u.test(term)
        && entry.words.some((word) => oneEditAway(term, word))) return 0;
    return -1;
}

export function searchTransactions(index, query) {
    const terms = tokenize(query.replace(/(?<=\d)[\s\u00a0\u202f](?=\d{3}(?:\D|$))/g, ""));
    if (!terms.length) return index.map(({ transaction }) => transaction);
    const phrase = terms.join(" ");

    function rank(fuzzy) {
        const matches = [];
        for (const entry of index) {
            let weakestMatch = 3;
            let total = 0;
            for (const term of terms) {
                const score = scoreTerm(entry, term, fuzzy);
                if (score < 0) {
                    weakestMatch = -1;
                    break;
                }
                weakestMatch = Math.min(weakestMatch, score);
                total += score;
            }
            if (weakestMatch < 0) continue;
            const description = ` ${entry.description} `;
            const tier = description.includes(` ${phrase} `) ? 5
                : description.includes(` ${phrase}`) ? 4 : weakestMatch;
            matches.push({ transaction: entry.transaction, tier, total });
        }
        return matches.sort((a, b) => b.tier - a.tier || b.total - a.total)
            .map(({ transaction }) => transaction);
    }

    const exact = rank(false);
    return exact.length || !terms.some((term) => term.length >= 4 && /^\p{L}+$/u.test(term))
        ? exact : rank(true);
}
