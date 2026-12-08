import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    deleteJourney,
    getJourneyBalanceSummaries,
    getJourneys,
} from "../services/journeyService";
import { getSharedJourneys } from "../services/journeyShareService";
import AppLayout from "../components/AppLayout";

import "../styles/JourneyPage.css";
import "../styles/Common.css";
import "../styles/MobileDevice.css";

import {
    FaArrowRight,
    FaBell,
    FaCheckCircle,
    FaClock,
    FaHandHoldingUsd,
    FaMoneyBillWave,
    FaPlus,
    FaReceipt,
    FaTrash,
    FaUsers,
} from "react-icons/fa";
import { GiAirplaneDeparture } from "react-icons/gi";
import { CiCalendarDate } from "react-icons/ci";
import { FaCartFlatbedSuitcase, FaEllipsisVertical, FaUserGroup } from "react-icons/fa6";
import { FaEarthAmericas, FaPen, FaShareNodes, FaXmark } from "react-icons/fa6";

function parseLocalDate(dateString) {
    const [year, month, day] = dateString.split("-").map(Number);
    return new Date(year, month - 1, day);
}

function formatJourneyDate(dateString) {
    if (!dateString) return "";
    const date = parseLocalDate(dateString);
    const month = date.toLocaleString("en-US", { month: "short" }).toUpperCase();
    const day = String(date.getDate()).padStart(2, "0");
    return `${month} ${day}, ${date.getFullYear()}`;
}

function checkJourneyStatus(fromDateStr, toDateStr) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startDate = parseLocalDate(fromDateStr);
    startDate.setHours(0, 0, 0, 0);
    const lastDate = parseLocalDate(toDateStr);
    lastDate.setHours(0, 0, 0, 0);

    if (lastDate < startDate) return "Invalid";
    if (startDate > today) return "Upcoming";
    if (today <= lastDate) return "Ongoing";
    return "Past";
}

function sortJourneys(journeyData) {
    const priority = { Ongoing: 1, Upcoming: 2, Past: 3, Invalid: 4 };
    return [...journeyData].sort((a, b) => {
        const statusA = checkJourneyStatus(a.fromDate, a.toDate);
        const statusB = checkJourneyStatus(b.fromDate, b.toDate);

        if (statusA !== statusB) {
            return priority[statusA] - priority[statusB];
        }

        if (statusA === "Ongoing") {
            return parseLocalDate(a.toDate) - parseLocalDate(b.toDate);
        }

        if (statusA === "Upcoming") {
            return parseLocalDate(a.fromDate) - parseLocalDate(b.fromDate);
        }

        return parseLocalDate(b.toDate) - parseLocalDate(a.toDate);
    });
}

function formatMoney(amount, currency) {
    return `${Number(amount).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })} ${currency}`;
}

function JourneyPage() {
    const [journeys, setJourneys] = useState([]);
    const [sharedJourneys, setSharedJourneys] = useState([]);
    const [balanceSummaries, setBalanceSummaries] = useState([]);
    const [openMenuId, setOpenMenuId] = useState(null);
    const [activeFilter, setActiveFilter] = useState("All");
    const navigate = useNavigate();

    const summariesByJourneyId = useMemo(
        () => new Map(balanceSummaries.map((summary) => [summary.journeyId, summary])),
        [balanceSummaries]
    );

    const allJourneys = useMemo(
        () => [...journeys, ...sharedJourneys],
        [journeys, sharedJourneys]
    );

    const filterCounts = useMemo(() => ({
        All: allJourneys.length,
        Ongoing: allJourneys.filter(
            (journey) => checkJourneyStatus(journey.fromDate, journey.toDate) === "Ongoing"
        ).length,
        Upcoming: allJourneys.filter(
            (journey) => checkJourneyStatus(journey.fromDate, journey.toDate) === "Upcoming"
        ).length,
        Past: allJourneys.filter(
            (journey) => checkJourneyStatus(journey.fromDate, journey.toDate) === "Past"
        ).length,
    }), [allJourneys]);

    function filterJourneys(journeyData) {
        if (activeFilter === "All") return journeyData;
        return journeyData.filter(
            (journey) => checkJourneyStatus(journey.fromDate, journey.toDate) === activeFilter
        );
    }

    useEffect(() => {
        if (!localStorage.getItem("authToken")) {
            navigate("/login");
            return;
        }

        async function loadJourneys() {
            try {
                const [owned, shared, summaries] = await Promise.all([
                    getJourneys(),
                    getSharedJourneys(),
                    getJourneyBalanceSummaries(),
                ]);
                setJourneys(sortJourneys(owned));
                setSharedJourneys(sortJourneys(shared));
                setBalanceSummaries(summaries || []);
            } catch (error) {
                console.error(error);
                localStorage.removeItem("authToken");
                navigate("/login");
            }
        }

        loadJourneys();
    }, [navigate]);

    async function handleDeleteJourney(journeyId) {
        if (!confirm("🗑️ Are you sure you want to delete this journey?")) return;
        try {
            await deleteJourney(journeyId);
            setJourneys((current) => current.filter((journey) => journey.id !== journeyId));
            setBalanceSummaries((current) =>
                current.filter((summary) => summary.journeyId !== journeyId)
            );
            alert("✅ Journey deleted successfully!");
        } catch (error) {
            console.error(error);
            alert("❌ Delete failed! Please try again.");
        }
    }

    function openTransactions(journey, shared, balanceTab) {
        const journeyId = journey.id ?? journey.journeyId;
        navigate(`/journeys/${journeyId}/transactions`, {
            state: {
                ...(shared ? {
                    permission: journey.permission,
                    ownerEmail: journey.ownerEmail,
                } : {}),
                openBalanceModal: Boolean(balanceTab),
                balanceTab,
            },
        });
    }

    function getBalanceStatus(summary) {
        if (!summary?.hasSplitActivity) {
            return {
                statusClass: "empty",
                statusText: "No shared expenses",
                StatusIcon: FaReceipt,
                canViewBalance: false,
            };
        }

        const balances = summary.balances || [];
        const activeBalances = balances.filter(
            (item) => Number(item.amountOwed) > 0 || Number(item.amountReceivable) > 0
        );
        const pendingBalances = balances.filter(
            (item) => Number(item.pendingSentAmount) > 0
        );

        let statusClass = summary.unsettledBalanceCount > 0 ? "multiple" : "settled";
        let statusText = summary.unsettledBalanceCount > 0
            ? `${summary.unsettledBalanceCount} unsettled balance${
                summary.unsettledBalanceCount === 1 ? "" : "s"
            } in this trip`
            : "Everyone is settled up";
        let StatusIcon = summary.unsettledBalanceCount > 0 ? FaUsers : FaCheckCircle;

        if (pendingBalances.length === 1) {
            statusClass = "pending";
            statusText = `${formatMoney(
                pendingBalances[0].pendingSentAmount,
                pendingBalances[0].currency
            )} awaiting confirmation`;
            StatusIcon = FaClock;
        } else if (pendingBalances.length > 1) {
            statusClass = "pending";
            statusText = `${summary.myPendingPaymentCount} payments awaiting confirmation`;
            StatusIcon = FaClock;
        } else if (activeBalances.length === 1) {
            const balance = activeBalances[0];
            if (Number(balance.amountOwed) > 0) {
                statusClass = "owes";
                statusText = `You owe ${formatMoney(balance.amountOwed, balance.currency)}`;
                StatusIcon = FaMoneyBillWave;
            } else {
                statusClass = "receivable";
                statusText = `You are owed ${formatMoney(balance.amountReceivable, balance.currency)}`;
                StatusIcon = FaHandHoldingUsd;
            }
        } else if (activeBalances.length > 1) {
            statusClass = "multiple";
            statusText = `You have balances in ${activeBalances.length} currencies`;
            StatusIcon = FaUsers;
        }

        return { statusClass, statusText, StatusIcon, canViewBalance: true };
    }

    function renderBalanceStatus(summary, journey, shared) {
        const {
            statusClass,
            statusText,
            StatusIcon,
            canViewBalance,
        } = getBalanceStatus(summary);

        const content = (
            <>
                <span className="journey-balance-copy">
                    <StatusIcon aria-hidden="true" />
                    <strong>{statusText}</strong>
                </span>
                {canViewBalance && (
                    <span className="journey-balance-link">
                        View balance <FaArrowRight aria-hidden="true" />
                    </span>
                )}
            </>
        );

        if (!canViewBalance) {
            return (
                <div className={`journey-balance-status ${statusClass}`}>
                    {content}
                </div>
            );
        }

        return (
            <button
                type="button"
                className={`journey-balance-status ${statusClass}`}
                onClick={(event) => {
                    event.stopPropagation();
                    openTransactions(journey, shared, "balance");
                }}
            >
                {content}
            </button>
        );
    }

    function renderJourneyCard(journey, shared = false) {
        const journeyId = journey.id ?? journey.journeyId;
        const summary = summariesByJourneyId.get(journeyId);
        const startDate = parseLocalDate(journey.fromDate);
        const endDate = parseLocalDate(journey.toDate);
        const hasValidDates = endDate >= startDate;
        const totalDays = hasValidDates
            ? Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)) + 1
            : null;
        const status = checkJourneyStatus(journey.fromDate, journey.toDate);

        return (
            <div key={journeyId}>
                <div className="journey-card" onClick={() => openTransactions(journey, shared)}>
                    <div className="journey-card-header">
                        <div className="journey-card-title">{journey.journeyName}</div>
                        <div className="journey-time-currency">
                            {summary?.awaitingMyConfirmationCount > 0 && (
                                <button
                                    type="button"
                                    className="journey-payment-bell"
                                    title={`${summary.awaitingMyConfirmationCount} payment${
                                        summary.awaitingMyConfirmationCount === 1 ? "" : "s"
                                    } awaiting your confirmation`}
                                    aria-label="Open payments awaiting your confirmation"
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        openTransactions(journey, shared, "history");
                                    }}
                                >
                                    <FaBell />
                                    <span>{summary.awaitingMyConfirmationCount}</span>
                                </button>
                            )}
                            <div className={`journey-time ${status.toLowerCase()}`}>{status}</div>
                            <div className="journey-currency">{journey.defaultCurrency}</div>
                        </div>
                    </div>

                    <div className="journey-route">
                        {!shared && <FaEarthAmericas />}
                        {journey.originCountry} <GiAirplaneDeparture /> {journey.destinationCountry}
                    </div>
                    <div className="journey-dates">
                        <CiCalendarDate style={{ fontSize: "20px" }} />
                        {formatJourneyDate(journey.fromDate)} - {formatJourneyDate(journey.toDate)}
                    </div>
                    <div className="journey-date-and-share">
                        <div className="journey-total-days">
                            <FaCartFlatbedSuitcase />
                            {hasValidDates
                                ? `${totalDays} ${totalDays === 1 ? "day" : "days"}`
                                : "End date must be after start date"}
                        </div>
                        {!shared && journey.shared && (
                            <div
                                className="journey-share"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    navigate(`/journeys/${journeyId}/shares`);
                                }}
                            >
                                <FaShareNodes /> Shared with {journey.sharedUserCount}{" "}
                                {journey.sharedUserCount === 1 ? "person" : "people"}
                            </div>
                        )}
                    </div>

                    {shared && (
                        <div className="shared-journey-info">
                            <span className="shared-by">
                                <FaUserGroup /> Shared by: {journey.ownerEmail}
                            </span>
                            <span className={`permission-badge ${journey.permission.toLowerCase()}`}>
                                {journey.permission === "READ" ? "READ ONLY" : "CAN EDIT"}
                            </span>
                        </div>
                    )}

                    <div className="journey-card-footer">
                        {renderBalanceStatus(summary, journey, shared)}
                        {!shared && (
                            <div className="journey-actions">
                                {openMenuId === journeyId && (
                                    <div className="inline-actions">
                                        <button className="share-button" onClick={(event) => {
                                            event.stopPropagation();
                                            navigate(`/journeys/${journeyId}/shares`);
                                        }}><FaShareNodes /> Share</button>
                                        <button className="btn-primary edit-button" onClick={(event) => {
                                            event.stopPropagation();
                                            navigate(`/journeys/${journeyId}/edit`);
                                        }}><FaPen /> Edit</button>
                                        <button className="btn-danger" onClick={(event) => {
                                            event.stopPropagation();
                                            handleDeleteJourney(journeyId);
                                        }}><FaTrash /></button>
                                    </div>
                                )}
                                <button className="menu-button" onClick={(event) => {
                                    event.stopPropagation();
                                    setOpenMenuId(openMenuId === journeyId ? null : journeyId);
                                }}>
                                    {openMenuId === journeyId ? <FaXmark /> : <FaEllipsisVertical />}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    const newJourneyButton = (
        <button
            type="button"
            className="create-journey-bttn"
            onClick={() => navigate("/journeys/createjourney")}
        >
            <FaPlus aria-hidden="true" /> New Journey
        </button>
    );

    return (
        <AppLayout title="My Journeys" mobileTitleActions={newJourneyButton}>
            <div className="page-container">
                <div className="journey-toolbar">
                    {newJourneyButton}

                    <div className="journey-filters" aria-label="Filter journeys by status">
                        {["All", "Ongoing", "Upcoming", "Past"].map((filter) => (
                            <button
                                key={filter}
                                type="button"
                                className={activeFilter === filter ? "active" : ""}
                                onClick={() => setActiveFilter(filter)}
                            >
                                {filter}
                                <span>{filterCounts[filter]}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {filterJourneys(journeys).length > 0 ? (
                    <div className="journey-list">
                        {filterJourneys(journeys).map((journey) => renderJourneyCard(journey))}
                    </div>
                ) : (
                    <div className="journey-empty-state">
                        No {activeFilter === "All" ? "" : `${activeFilter.toLowerCase()} `}journeys.
                    </div>
                )}

                {sharedJourneys.length > 0 && (
                    <>
                        <h2 className="journey-section-title">Shared With Me</h2>
                        {filterJourneys(sharedJourneys).length > 0 ? (
                            <div className="journey-list">
                                {filterJourneys(sharedJourneys).map(
                                    (journey) => renderJourneyCard(journey, true)
                                )}
                            </div>
                        ) : (
                            <div className="journey-empty-state">
                                No shared {activeFilter === "All"
                                    ? ""
                                    : `${activeFilter.toLowerCase()} `}journeys.
                            </div>
                        )}
                    </>
                )}
            </div>
        </AppLayout>
    );
}

export default JourneyPage;
