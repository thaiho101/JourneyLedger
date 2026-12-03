import { API_BASE_URL } from "../config";

export async function getJourneyBalance(journeyId) {
    const token = localStorage.getItem("authToken");

    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/balance`,
        {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    if (!response.ok) {
        const message = await response.text();

        console.error(
            "Get journey balance failed:",
            response.status,
            message
        );

        throw new Error(message || "Failed to load journey balance");
    }

    return response.json();
}