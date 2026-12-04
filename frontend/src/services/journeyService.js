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
    if (response.status === 204) return null;
    return response.json();
}

export async function getJourneys() {
    const response = await fetch(`${API_BASE_URL}/api/journeys`, {
        method: "GET",
        headers: getHeaders(),
    });
    return readResponse(response, "Failed to load journeys");
}

export async function getJourneyBalanceSummaries() {
    const response = await fetch(
        `${API_BASE_URL}/api/journeys/balance-summaries`,
        { method: "GET", headers: getHeaders() }
    );
    return readResponse(response, "Failed to load journey balance summaries");
}

export async function createJourney(
    journeyName,
    originCountry,
    destinationCountry,
    fromDate,
    toDate,
    defaultCurrency
) {
    const response = await fetch(`${API_BASE_URL}/api/journeys`, {
        method: "POST",
        headers: getHeaders(true),
        body: JSON.stringify({
            journeyName,
            originCountry,
            destinationCountry,
            fromDate,
            toDate,
            defaultCurrency,
        }),
    });
    return readResponse(response, "Failed to create journey");
}

export async function deleteJourney(journeyId) {
    const response = await fetch(`${API_BASE_URL}/api/journeys/${journeyId}`, {
        method: "DELETE",
        headers: getHeaders(),
    });
    return readResponse(response, "Failed to delete journey");
}

export async function getJourneyById(journeyId) {
    const response = await fetch(`${API_BASE_URL}/api/journeys/${journeyId}`, {
        method: "GET",
        headers: getHeaders(true),
    });
    return readResponse(response, "Failed to load journey");
}

export async function updateJourney(
    journeyId,
    journeyName,
    originCountry,
    destinationCountry,
    fromDate,
    toDate,
    defaultCurrency
) {
    const response = await fetch(`${API_BASE_URL}/api/journeys/${journeyId}`, {
        method: "PUT",
        headers: getHeaders(true),
        body: JSON.stringify({
            journeyName,
            originCountry,
            destinationCountry,
            fromDate,
            toDate,
            defaultCurrency,
        }),
    });
    return readResponse(response, "Failed to update journey");
}


