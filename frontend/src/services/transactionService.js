import { t } from "../i18n/language";
import { API_BASE_URL } from "../config";

export async function getTransactions(journeyId) {
    const token = localStorage.getItem('authToken');

    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/transactions`,
        {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`,
            },
        },
    );

    if (!response.ok) {
        throw new Error(t("Could not load transactions."));
    }

    return response.json();
}

export async function createTransaction(journeyId, transactionRequest) {
    const token = localStorage.getItem("authToken");

    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/transactions`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(transactionRequest),
        }
    );

    if (!response.ok) {
        const message = await response.text();
        console.log("Create transaction failed:", response.status, message);
        throw new Error(message || "Failed to create transaction");
    }

    return response.json();
}

export async function deleteTransaction(journeyId, transactionId) {
    const token = localStorage.getItem("authToken");

    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/transactions/${transactionId}`,
        {
            method: "DELETE",
            headers: {
                Authorization: `Bearer ${token}`,
            }
        }
    );

    if (!response.ok) {
        console.log("Delete transaction failed:", response.status);
        throw new Error(response.status.toString());
    }

    return true;
}

export async function updateTransaction(
    journeyId,
    transactionId,
    transactionRequest
) {
    const token = localStorage.getItem("authToken");

    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/transactions/${transactionId}`,
        {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(transactionRequest),
        }
    );

    if (!response.ok) {
        const message = await response.text();
        console.log("Update transaction failed:", response.status, message);
        throw new Error(message || "Failed to update transaction");
    }

    return response.json();
}

export async function getCategorySummary(journeyId) {
    const token = localStorage.getItem("authToken");

    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${journeyId}/transactions/category-summary`,
        {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    )

    if (!response.ok) {
        console.log("Get category summary failed", response.status);
        throw new Error(response.status.toString());
    }

    return response.json();
}
export async function getTransactionHistory(journeyId, transactionId, signal, before) {
    const transactionPath = transactionId == null ? "" : `/${encodeURIComponent(transactionId)}`;
    const cursor = before == null ? "" : `?before=${encodeURIComponent(before)}`;
    const response = await fetch(
        `${API_BASE_URL}/api/journeys/${encodeURIComponent(journeyId)}/transactions${transactionPath}/history${cursor}`,
        { headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` }, signal }
    );
    if (!response.ok) throw new Error(t("Unable to load transaction history."));
    return response.json();
}
