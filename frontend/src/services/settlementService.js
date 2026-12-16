import { API_BASE_URL } from "../config";

function getHeaders(includeJson = false) {
    const token = localStorage.getItem("authToken");

    return {
        Authorization: `Bearer ${token}`,
        ...(includeJson ? { "Content-Type": "application/json" } : {}),
    };
}

async function readResponse(response, fallbackMessage) {
    if (!response.ok) {
        const message = await response.text();
        throw new Error(message || fallbackMessage);
    }

    if (response.status === 204) {
        return null;
    }

    return response.json();
}

export async function getCurrentUser() {
    const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
        method: "GET",
        headers: getHeaders(),
    });

    return readResponse(response, "Failed to load the current user");
}

export async function getSettlements(journeyId) {
    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/settlements`,
        {
            method: "GET",
            headers: getHeaders(),
        }
    );

    return readResponse(response, "Failed to load payment history");
}

export async function getBalanceDetails(journeyId, debt) {
    const query = new URLSearchParams({
        fromUserId: debt.fromUserId,
        toUserId: debt.toUserId,
        currency: debt.currency,
        direct: Boolean(debt.debtPath),
    });

    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/balance/details?${query}`,
        {
            method: "GET",
            headers: getHeaders(),
        }
    );

    return readResponse(response, "Failed to load balance details");
}

export async function createSettlement(journeyId, request) {
    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/settlements`,
        {
            method: "POST",
            headers: getHeaders(true),
            body: JSON.stringify(request),
        }
    );

    return readResponse(response, "Failed to record payment");
}

export async function confirmSettlement(journeyId, settlementId) {
    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/settlements/${settlementId}/confirm`,
        {
            method: "POST",
            headers: getHeaders(),
        }
    );

    return readResponse(response, "Failed to confirm payment");
}

export async function rejectSettlement(journeyId, settlementId, reason) {
    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/settlements/${settlementId}/reject`,
        {
            method: "POST",
            headers: getHeaders(true),
            body: JSON.stringify({ reason }),
        }
    );

    return readResponse(response, "Failed to reject payment");
}

export async function cancelSettlement(journeyId, settlementId) {
    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/settlements/${settlementId}/cancel`,
        {
            method: "POST",
            headers: getHeaders(),
        }
    );

    return readResponse(response, "Failed to cancel payment");
}
