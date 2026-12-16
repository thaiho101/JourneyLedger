import { useState } from "react";
import { getLanguage, saveLanguage, t } from "../i18n/language";

export default function LanguagePicker() {
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    async function changeLanguage(event) {
        setSaving(true);
        setError("");
        try {
            await saveLanguage(event.target.value);
        } catch (failure) {
            setError(failure.message || t("Could not save language preference."));
        } finally {
            setSaving(false);
        }
    }

    return (
        <label className="language-picker">
            {t("Language")}{" "}
            <select value={getLanguage()} disabled={saving} onChange={changeLanguage}>
                <option value="en">English</option>
                <option value="vi">Tiếng Việt</option>
            </select>
            {error && <span role="alert">{error}</span>}
        </label>
    );
}
