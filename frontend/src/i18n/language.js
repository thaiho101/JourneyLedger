import { countryCodes } from "./countries.js";
import { API_BASE_URL } from "../config.js";
import vietnamese from "./vi.js";

const key = "journeyledger.language";
let language = localStorage.getItem(key) ?? (navigator.language.startsWith("vi") ? "vi" : "en");
const listeners = new Set();

export function getLanguage() { return language; }
export function getLocale() { return language === "vi" ? "vi-VN" : "en-US"; }

export function subscribeLanguage(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function setLanguage(value) {
    if (value !== "vi" && value !== "en") return;
    language = value;
    localStorage.setItem(key, value);
    document.documentElement.lang = value;
    listeners.forEach((listener) => listener());
}

document.documentElement.lang = language;

export function countryName(country) {
    if (language !== "vi" || !Object.hasOwn(countryCodes, country)) return country;
    return new Intl.DisplayNames([getLocale()], { type: "region" }).of(countryCodes[country]);
}

export function t(message, values = {}) {
    if (typeof message !== "string") return message;
    const text = language === "vi" && Object.hasOwn(vietnamese, message) ? vietnamese[message] : message;
    return text.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
}

async function accountLanguage(token, options) {
    const response = await fetch(`${API_BASE_URL}/api/settings/language`, {
        ...options,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });
    if (!response.ok) throw new Error(t("Could not save language preference."));
    return response;
}

export async function syncAccountLanguage() {
    const token = localStorage.getItem("authToken");
    if (!token) return;
    const response = await accountLanguage(token);
    const preference = await response.json();
    if (token === localStorage.getItem("authToken")) {
        setLanguage(preference.language ?? localStorage.getItem(key) ?? "en");
    }
}

export async function saveLanguage(value) {
    const token = localStorage.getItem("authToken");
    if (token) await accountLanguage(token, { method: "PUT", body: JSON.stringify({ language: value }) });
    setLanguage(value);
}
