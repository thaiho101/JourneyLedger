import { getLocale } from "../i18n/language.js";
export function formatAmount(amount, currency, locale = getLocale()) {
    const value = Number(amount);
    const fractionDigits = currency === "VND" && Number.isInteger(value) ? 0 : 2;

    return value.toLocaleString(locale, {
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: 2,
    });
}

export function formatMoney(amount, currency, locale) {
    return `${formatAmount(amount, currency, locale)} ${currency}`;
}

export function equalShare(amount, currency, participantCount, participantIndex) {
    const value = Number(amount);
    if (!participantCount || participantIndex < 0) return 0;

    const unitsPerWhole = currency === "VND" && Number.isInteger(value) ? 1 : 100;
    const totalUnits = Math.round(value * unitsPerWhole);
    const baseUnits = Math.floor(totalUnits / participantCount);
    const extraUnit = participantIndex < totalUnits % participantCount ? 1 : 0;

    return (baseUnits + extraUnit) / unitsPerWhole;
}
