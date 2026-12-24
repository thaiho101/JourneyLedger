import usePendingAction from "../hooks/usePendingAction";
import { t } from "../i18n/language";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";

import JourneyAvatar from "../components/JourneyAvatar";
import AppLayout from "../components/AppLayout";

import {
    getJourneyShares,
    getShareSuggestions,
    shareJourney,
    updateJourneyPermission,
    removeJourneyShare
} from "../services/journeyShareService";

import "../styles/ShareJourneyPage.css";
import "../styles/Common.css";

function ShareJourneyPage() {
    const request = usePendingAction();
    const { journeyId } = useParams();

    const [email, setEmail] = useState("");
    const [suggestions, setSuggestions] = useState([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [permission, setPermission] = useState("READ");
    const [shares, setShares] = useState([]);

    const [loading, setLoading] = useState(true);

    const [errorMessage, setErrorMessage] = useState("");
    const [successMessage, setSuccessMessage] = useState("");

    useEffect(() => {
        async function loadShares() {
            try {
                setLoading(true);
                setErrorMessage("");

                const data = await getJourneyShares(journeyId);
                setShares(data);
            } catch (error) {
                console.error(error);
                setErrorMessage(t("Unable to load shared users."));
            } finally {
                setLoading(false);
            }
        }

        loadShares();
    }, [journeyId]);

    useEffect(() => {
        if (!showSuggestions) return;
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            getShareSuggestions(journeyId, email.trim(), controller.signal)
                .then(setSuggestions)
                .catch((error) => {
                    if (error.name !== "AbortError") setSuggestions([]);
                });
        }, 200);
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [email, journeyId, showSuggestions]);

    async function handleShareJourney(event) {
        event.preventDefault();

        const trimmedEmail = email.trim();

        if (!trimmedEmail) {
            setErrorMessage(t("Please enter an email address."));
            return;
        }

        if (!request.start("share")) return;
        try {
            setErrorMessage("");
            setSuccessMessage("");

            const newShare = await shareJourney(
                journeyId,
                trimmedEmail,
                permission
            );

            setShares((currentShares) => [
                ...currentShares,
                newShare
            ]);

            setEmail("");
            setShowSuggestions(false);
            setSuggestions([]);
            setPermission("READ");
            setSuccessMessage(t("Journey shared successfully."));
        } catch (error) {
            console.error(error);
            setErrorMessage(t("Unable to share this journey. Please check the email address and try again."));
        } finally {
            request.finish();
        }
    }

    async function handlePermissionChange(userId, newPermission) {
        if (!request.start(`permission-${userId}`)) return;
        try {
            setErrorMessage("");
            setSuccessMessage("");

            const updatedShare = await updateJourneyPermission(
                journeyId,
                userId,
                newPermission
            );

            setShares((currentShares) =>
                currentShares.map((share) =>
                    share.userId === userId
                        ? updatedShare
                        : share
                )
            );

            setSuccessMessage(t("Permission updated successfully."));
        } catch (error) {
            console.error(error);
            setErrorMessage(t("Unable to update permission."));
        } finally {
            request.finish();
        }
    }

    async function handleRemoveShare(userId, sharedEmail) {
        const confirmed = window.confirm(
            t("Remove access for {email}?", { email: sharedEmail })
        );

        if (!confirmed) {
            return;
        }

        if (!request.start(`remove-${userId}`)) return;
        try {
            setErrorMessage("");
            setSuccessMessage("");

            await removeJourneyShare(journeyId, userId);

            setShares((currentShares) =>
                currentShares.filter(
                    (share) => share.userId !== userId
                )
            );

            setSuccessMessage(t("Shared access removed."));
        } catch (error) {
            console.error(error);
            setErrorMessage(t("Unable to remove shared access."));
        } finally {
            request.finish();
        }
    }

    return (
        <AppLayout title={<span className="share-page-title">{t("Share Journey")}</span>} showBackButton>
            <div className="share-page-container">
                <section className="share-form-card">
                    <div className="share-form-header">
                        <h2>{t("Share this journey")}</h2>

                        <p>{t("Invite another registered user using their email address.")}</p>
                    </div>

                    <form
                        className="share-form"
                        onSubmit={handleShareJourney}
                    >
                        <div className="share-form-group share-email-group"
                            onBlur={(event) => {
                                if (!event.currentTarget.contains(event.relatedTarget)) setShowSuggestions(false);
                            }}
                            onKeyDown={(event) => {
                                if (event.key === "Escape") setShowSuggestions(false);
                            }}>
                            <label htmlFor="shared-user-email">{t("Email address")}</label>

                            <input
                                id="shared-user-email"
                                type="email"
                                value={email}
                                onFocus={() => setShowSuggestions(true)}
                                onChange={(event) => {
                                    setEmail(event.target.value);
                                    setSuggestions([]);
                                    setShowSuggestions(true);
                                }}
                                placeholder="friend@example.com"
                                autoComplete="email"
                                required
                            />
                            {showSuggestions && suggestions.length > 0 && (
                                <ul className="share-email-suggestions" aria-label={t("Previously invited people")}>
                                    {suggestions.map((person) => (
                                        <li key={person.id}>
                                            <button type="button"
                                                // Safari may blur the email field before dispatching the click.
                                                onMouseDown={(event) => event.preventDefault()}
                                                onClick={() => {
                                                    setEmail(person.email);
                                                    setSuggestions([]);
                                                    setShowSuggestions(false);
                                                }}>
                                                <strong>{[person.firstName, person.lastName].filter(Boolean).join(" ")}</strong>
                                                <span>{person.email}</span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="share-form-group">
                            <label htmlFor="journey-permission">{t("Permission")}</label>

                            <select
                                id="journey-permission"
                                value={permission}
                                onChange={(event) =>
                                    setPermission(event.target.value)
                                }
                            >
                                <option value="READ">{t("Read only")}</option>

                                <option value="EDIT">{t("Can edit transactions")}</option>
                            </select>
                        </div>

                        <button
                            type="submit"
                            className="share-submit-button"
                            disabled={request.pending !== null} aria-busy={request.pending === "share"} data-pending={request.pending === "share"}
                        >
                            {t("Share Journey")}
                        </button>
                    </form>

                    {errorMessage && (
                        <div className="share-message error">
                            {errorMessage}
                        </div>
                    )}

                    {successMessage && (
                        <div className="share-message success">
                            {successMessage}
                        </div>
                    )}
                </section>

                <section className="shared-users-card">
                    <div className="shared-users-header">
                        <div>
                            <h2>{t("People with access")}</h2>

                            <p>{t("Manage permissions or remove access.")}</p>
                        </div>

                        <span className="shared-user-count">
                            {shares.length}
                        </span>
                    </div>

                    {loading ? (
                        <p className="shared-users-empty">{t("Loading shared users...")}</p>
                    ) : shares.length === 0 ? (
                        <p className="shared-users-empty">{t("This journey has not been shared yet.")}</p>
                    ) : (
                        <div className="shared-users-list">
                            {shares.map((share) => (
                                <div
                                    className="shared-user-row"
                                    key={share.userId}
                                >
                                    <div className="shared-user-details">
                                        <JourneyAvatar journeyId={journeyId} userId={share.userId}
                                            name={share.email} className="shared-user-avatar" />

                                        <div>
                                            <div className="shared-user-email">
                                                {share.email}
                                            </div>

                                            <div className="shared-user-description">{t("Shared journey access")}</div>
                                        </div>
                                    </div>

                                    <div className="shared-user-actions">
                                        <select
                                            className="shared-permission-select"
                                            disabled={request.pending !== null} aria-busy={`permission-${share.userId}` === request.pending} data-pending={`permission-${share.userId}` === request.pending}
                                            value={share.permission}
                                            onChange={(event) =>
                                                handlePermissionChange(
                                                    share.userId,
                                                    event.target.value
                                                )
                                            }
                                        >
                                            <option value="READ">{t("Read only")}</option>

                                            <option value="EDIT">{t("Can edit")}</option>
                                        </select>

                                        <button
                                            type="button"
                                            className="remove-share-button"
                                            disabled={request.pending !== null} aria-busy={`remove-${share.userId}` === request.pending} data-pending={`remove-${share.userId}` === request.pending}
                                            onClick={() =>
                                                handleRemoveShare(
                                                    share.userId,
                                                    share.email
                                                )
                                            }
                                        >{t("Remove")}</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </div>
        </AppLayout>
    );
}

export default ShareJourneyPage;