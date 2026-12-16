import { useState } from "react";
import { getLocale, t } from "../i18n/language";
import { digitsToAmount, inputFractionDigits, parsePastedAmount } from "../utils/moneyInput";

export default function MoneyInput({ currency, value, onChange, min, max, ...props }) {
    const locale = getLocale();
    const scale = inputFractionDigits(currency || "USD");
    const [invalidPaste, setInvalidPaste] = useState(false);
    const format = (amount) => Number(amount).toLocaleString(locale, {
        minimumFractionDigits: scale,
        maximumFractionDigits: Math.max(scale, String(amount).split(".")[1]?.length ?? 0),
    });
    const display = value === "" || value == null ? "" : format(value);
    function update(input, next) {
        setInvalidPaste(next === null);
        input.setCustomValidity(next === null ? t("Enter a valid amount.")
            : next !== "" && min != null && Number(next) < Number(min) ? t("Amount is below the minimum.")
                : next !== "" && max != null && Number(next) > Number(max) ? t("Amount exceeds the maximum.") : "");
        if (next !== null) onChange({ target: { value: next } });
    }
    return (
        <input {...props} type="text" inputMode="numeric" value={display} placeholder={format(0)}
            aria-invalid={invalidPaste || undefined}
            onChange={(event) => update(event.target, digitsToAmount(event.target.value.replace(/\D/g, ""), scale))}
            onPaste={(event) => {
                event.preventDefault();
                update(event.currentTarget, parsePastedAmount(event.clipboardData.getData("text"), locale, scale, currency));
            }} />
    );
}
