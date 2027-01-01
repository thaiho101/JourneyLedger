const storageKey = "journeyledger.theme";
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

export const themeLabels = {
    system: "System",
    light: "Light",
    dark: "Dark",
};

export function getThemePreference() {
    const preference = localStorage.getItem(storageKey);
    return Object.hasOwn(themeLabels, preference) ? preference : "system";
}

function applyTheme() {
    const preference = getThemePreference();
    const dark = preference === "dark" || (preference === "system" && systemTheme.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function saveThemePreference(preference) {
    if (!Object.hasOwn(themeLabels, preference)) return;
    localStorage.setItem(storageKey, preference);
    applyTheme();
}

systemTheme.addEventListener("change", applyTheme);
window.addEventListener("storage", (event) => {
    if (event.key === storageKey || event.key === null) applyTheme();
});
applyTheme();
