import { t } from "../i18n/language";
import { API_BASE_URL } from "../config";

export async function login(email, password) {
    const response = await fetch(
        `${API_BASE_URL}/api/auth/login`,
        {
            method: "POST",
            signal: AbortSignal.timeout(15_000),
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email,
                password
            })
        }
    );

    if (!response.ok) {
        throw Object.assign(new Error("Sign-in failed"), { status: response.status });
    }

    return response.json();
}

export async function register(firstName, lastName, email, password, preferredCurrency) {
    const response = await fetch(
        `${API_BASE_URL}/api/auth/register`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                firstName,
                lastName,
                email,
                password,
                preferredCurrency
            })
        }
    );

    if (!response.ok) {
        console.log("Register failed:", response.status);
        throw new Error(response.status.toString()); 
    }

    return response.json();
}

export async function submitPasswordReset(path, payload) {
    const response = await fetch(`${API_BASE_URL}/api/auth/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    if (response.status === 400 && path === "reset-password") {
        throw new Error(t("This reset link is invalid or expired. Request a new link."));
    }
    if (!response.ok) {
        throw new Error(t("Unable to complete the request. Please try again."));
    }
    return response.json();
}
