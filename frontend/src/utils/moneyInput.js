export function inputFractionDigits(currency) {
    return new Intl.NumberFormat("en", { style: "currency", currency })
        .resolvedOptions().maximumFractionDigits;
}

export function digitsToAmount(digits, scale) {
    if (!digits) return "";
    const significant = digits.replace(/^0+(?=\d)/, "");
    if (significant.length > 13 + scale) return null;
    if (scale === 0) return significant;
    const padded = significant.padStart(scale + 1, "0");
    return `${padded.slice(0, -scale)}.${padded.slice(-scale)}`;
}

export function parsePastedAmount(text, locale, scale, currency) {
    let amount = text.trim();
    if (currency) {
        const symbol = new Intl.NumberFormat(locale, { style: "currency", currency })
            .formatToParts(0).find((part) => part.type === "currency")?.value;
        for (const unit of new Set([currency, symbol])) {
            if (!unit) continue;
            if (amount.startsWith(unit)) amount = amount.slice(unit.length).trim();
            else if (amount.endsWith(unit)) amount = amount.slice(0, -unit.length).trim();
        }
    }
    const parts = new Intl.NumberFormat(locale).formatToParts(1234.5);
    const group = parts.find((part) => part.type === "group").value;
    const decimal = parts.find((part) => part.type === "decimal").value;
    const [whole, fraction, extra] = amount.split(decimal);
    const groups = whole.split(group);
    if (extra !== undefined || (fraction !== undefined && (!/^\d+$/.test(fraction) || fraction.length > scale))) return null;
    if (!/^\d+$/.test(groups[0]) || (groups.length > 1 && (groups[0].length > 3 || groups.slice(1).some((part) => !/^\d{3}$/.test(part))))) return null;
    return digitsToAmount(groups.join("") + (fraction ?? "").padEnd(scale, "0"), scale);
}
