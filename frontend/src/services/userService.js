import { API_BASE_URL } from "../config";

export async function getCurrentUser() {
    const token = localStorage.getItem("authToken");
    const response = await fetch(
        `${API_BASE_URL}/api/auth/me`,
        {
            method: "GET",
            headers: {
                Authorization: `Bearer ${token}`
            }
        }
    );

    if (!response.ok) {
        console.log("Get current user info failed", response.status);
        throw new Error(response.status.toString());
    }

    return response.json();
}
export async function getAvatar(signal) {
    const response = await fetch(`${API_BASE_URL}/api/account/avatar`, {
        signal,
        headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
    });
    if (response.status === 204) return null;
    if (!response.ok) throw new Error("Avatar could not be loaded.");
    return response.blob();
}

export async function saveAvatar(image) {
    const body = new FormData();
    body.append("image", image, "avatar.png");
    const response = await fetch(`${API_BASE_URL}/api/account/avatar`, {
        method: "PUT",
        body,
        headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
    });
    if (!response.ok) throw new Error("Avatar could not be saved.");
}

const participantAvatarRequests = new Map();

export function getParticipantAvatar(journeyId, userId) {
    const token = localStorage.getItem("authToken");
    const path = `/api/journeys/${encodeURIComponent(journeyId)}/participants/${encodeURIComponent(userId)}/avatar`;
    const key = JSON.stringify([token, path]);
    if (!participantAvatarRequests.has(key)) {
        const request = fetch(`${API_BASE_URL}${path}`, {
            headers: { Authorization: `Bearer ${token}` },
        }).then((response) => response.ok && response.status !== 204 ? response.blob() : null)
            .finally(() => participantAvatarRequests.delete(key));
        participantAvatarRequests.set(key, request);
    }
    return participantAvatarRequests.get(key);
}
