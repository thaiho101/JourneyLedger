import usePendingAction from "../hooks/usePendingAction";
import { useState } from "react";
import { getLanguage, saveLanguage, t } from "../i18n/language";

export default function LanguagePicker() {
    const request = usePendingAction();
    const [error, setError] = useState("");
    const saving = request.pending !== null;

    async function changeLanguage(event) {
        setError("");
        if (!request.start()) return;
        try {
            await saveLanguage(event.target.value);
        } catch (failure) {
            setError(failure.message || t("Could not save language preference."));
        } finally {
            request.finish();
        }
    }

    return (
        <label className="language-picker">
            {t("Language")}{" "}
            <select value={getLanguage()} disabled={saving} aria-busy={saving} data-pending={saving} onChange={changeLanguage}>
                <option value="en">English</option>
                <option value="vi">Tiếng Việt</option>
            </select>
            {error && <span role="alert">{error}</span>}
        </label>
    );
}
