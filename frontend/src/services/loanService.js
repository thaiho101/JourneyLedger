import { API_BASE_URL } from "../config";
import { t } from "../i18n/language";

export async function loanRequest(journeyId, path = "", body, signal) {
    const response = await fetch(`${API_BASE_URL}/api/journeys/${journeyId}/loans${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
            Authorization: `Bearer ${localStorage.getItem("authToken")}`,
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        signal,
    });
    if (!response.ok) {
        const messages = {
            400: "Check the loan amount and transfer date.",
            401: "Sign in to view loans.",
            403: "You do not have access to this loan.",
            404: "Loan or participant not found.",
            409: "The loan changed or the payment exceeds the remaining balance. Refresh and try again.",
        };
        throw new Error(t(messages[response.status] || "Loans are temporarily unavailable."));
    }
    return response.status === 204 ? null : response.json();
}
