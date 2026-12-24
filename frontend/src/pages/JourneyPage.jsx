import usePendingAction from "../hooks/usePendingAction";
import { formatMoney } from "../utils/money";
import { getLocale, t } from "../i18n/language";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
    deleteJourney,
    getJourneyBalanceSummaries,
    getJourneys,
} from "../services/journeyService";
import { getSharedJourneys } from "../services/journeyShareService";
import AppLayout from "../components/AppLayout";
import JourneyRoute from "../components/JourneyRoute";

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
import { FiSearch, FiX } from "react-icons/fi";
import { CiCalendarDate } from "react-icons/ci";
import { FaCartFlatbedSuitcase, FaEllipsisVertical, FaUserGroup } from "react-icons/fa6";
import { FaPen, FaShareNodes, FaXmark } from "react-icons/fa6";

function parseLocalDate(dateString) {
    const [year, month, day] = dateString.split("-").map(Number);
    return new Date(year, month - 1, day);
}

function formatJourneyDate(dateString) {
    if (!dateString) return "";
    const date = parseLocalDate(dateString);
    return date.toLocaleDateString(getLocale(), { day: "2-digit", month: "short", year: "numeric" });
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

function searchKey(value) {
    return value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

function openedShareKey(journey) {
    return `journeyledger.opened-share.${journey.shareId}`;
}

function sortJourneys(journeyData) {
    const priority = { Ongoing: 1, Upcoming: 2, Past: 3, Invalid: 4 };
    return [...journeyData].sort((a, b) => {
        if (a.isNewShare !== b.isNewShare) return Number(b.isNewShare) - Number(a.isNewShare);
        if (a.isNewShare && b.isNewShare) return Date.parse(b.sharedAt) - Date.parse(a.sharedAt);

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



function JourneyPage() {
    const request = usePendingAction();
    const [journeys, setJourneys] = useState([]);
    const [sharedJourneys, setSharedJourneys] = useState([]);
    const [balanceSummaries, setBalanceSummaries] = useState([]);
    const [openMenuId, setOpenMenuId] = useState(null);
    const [activeFilter, setActiveFilter] = useState("All");
    const [search, setSearch] = useState("");
    const [searchOpen, setSearchOpen] = useState(false);
    const searchInput = useRef(null);
    const searchToggle = useRef(null);
    const navigate = useNavigate();

    const summariesByJourneyId = useMemo(
        () => new Map(balanceSummaries.map((summary) => [summary.journeyId, summary])),
        [balanceSummaries]
    );

    const matchingJourneys = useMemo(() => {
        const query = searchKey(search);
        return sortJourneys([
            ...journeys.map((journey) => ({ ...journey, isNewShare: false })),
            ...sharedJourneys.map((journey) => ({
                ...journey,
                receivedShare: true,
                isNewShare: Boolean(journey.sharedAt && journey.shareId
                    && !localStorage.getItem(openedShareKey(journey))),
            })),
        ].filter((journey) => searchKey(journey.journeyName ?? "").includes(query)));
    }, [journeys, sharedJourneys, search]);

    const filterCounts = { All: matchingJourneys.length, Ongoing: 0, Upcoming: 0, Past: 0 };
    const visibleJourneys = matchingJourneys.filter((journey) => {
        const status = checkJourneyStatus(journey.fromDate, journey.toDate);
        if (status !== "Invalid") filterCounts[status] += 1;
        return activeFilter === "All" || status === activeFilter;
    });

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
                setJourneys(owned);
                setSharedJourneys(shared);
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
        if (!confirm(t("🗑️ Are you sure you want to delete this journey?"))) return;
        if (!request.start(journeyId)) return;
        try {
            await deleteJourney(journeyId);
            setJourneys((current) => current.filter((journey) => journey.id !== journeyId));
            setBalanceSummaries((current) =>
                current.filter((summary) => summary.journeyId !== journeyId)
            );
            alert(t("✅ Journey deleted successfully!"));
        } catch (error) {
            console.error(error);
            alert(t("❌ Delete failed! Please try again."));
        } finally {
            request.finish();
        }
    }

    function openTransactions(journey, shared, balanceTab) {
        const journeyId = journey.id ?? journey.journeyId;
        if (journey.isNewShare) localStorage.setItem(openedShareKey(journey), "1");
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
                statusText: t("No shared expenses"),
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
            ? t(summary.unsettledBalanceCount === 1 ? "{count} unsettled balance in this trip" : "{count} unsettled balances in this trip",
                { count: summary.unsettledBalanceCount })
            : t("Everyone is settled up");
        let StatusIcon = summary.unsettledBalanceCount > 0 ? FaUsers : FaCheckCircle;

        if (pendingBalances.length === 1) {
            statusClass = "pending";
            statusText = t("{amount} awaiting confirmation", {
                amount: formatMoney(pendingBalances[0].pendingSentAmount, pendingBalances[0].currency),
            });
            StatusIcon = FaClock;
        } else if (pendingBalances.length > 1) {
            statusClass = "pending";
            statusText = t("{count} payments awaiting confirmation", { count: summary.myPendingPaymentCount });
            StatusIcon = FaClock;
        } else if (activeBalances.length === 1) {
            const balance = activeBalances[0];
            if (Number(balance.amountOwed) > 0) {
                statusClass = "owes";
                statusText = t("You owe {amount}", { amount: formatMoney(balance.amountOwed, balance.currency) });
                StatusIcon = FaMoneyBillWave;
            } else {
                statusClass = "receivable";
                statusText = t("You are owed {amount}", { amount: formatMoney(balance.amountReceivable, balance.currency) });
                StatusIcon = FaHandHoldingUsd;
            }
        } else if (activeBalances.length > 1) {
            statusClass = "multiple";
            statusText = t("You have balances in {count} currencies", { count: activeBalances.length });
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
                    <span className="journey-balance-link">{t("View balance")}{" "}<FaArrowRight aria-hidden="true" />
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
                                    aria-label={t("Open payments awaiting your confirmation")}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        openTransactions(journey, shared, "history");
                                    }}
                                >
                                    <FaBell />
                                    <span>{summary.awaitingMyConfirmationCount}</span>
                                </button>
                            )}
                            <div className={`journey-time ${status.toLowerCase()}`}>{t(status)}</div>
                            <div className="journey-currency">{journey.defaultCurrency}</div>
                        </div>
                    </div>

                    <JourneyRoute origin={journey.originCountry} destination={journey.destinationCountry} />
                    <div className="journey-dates">
                        <CiCalendarDate style={{ fontSize: "20px" }} />
                        {formatJourneyDate(journey.fromDate)} - {formatJourneyDate(journey.toDate)}
                    </div>
                    <div className="journey-date-and-share">
                        <div className="journey-total-days">
                            <FaCartFlatbedSuitcase />
                            {hasValidDates
                                ? `${totalDays} ${totalDays === 1 ? t("day") : t("days")}`
                                : t("End date must be after start date")}
                        </div>
                        {!shared && journey.shared && (
                            <div
                                className="journey-share"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    navigate(`/journeys/${journeyId}/shares`);
                                }}
                            >
                                <FaShareNodes />{" "}{t("Shared with")}{" "}{journey.sharedUserCount}{" "}
                                {journey.sharedUserCount === 1 ? t("person") : t("people")}
                            </div>
                        )}
                    </div>

                    {shared && (
                        <div className="shared-journey-info">
                            <span className="shared-by">
                                <FaUserGroup aria-hidden="true" />{" "}{t("{owner} shared this with you", { owner: journey.ownerName || journey.ownerEmail })}
                            </span>
                            {journey.isNewShare && <span className="permission-badge">{t("Newly shared")}</span>}
                            <span className={`permission-badge ${journey.permission.toLowerCase()}`}>
                                {journey.permission === "READ" ? t("READ ONLY") : t("CAN EDIT")}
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
                                        }}><FaShareNodes />{" "}{t("Share")}</button>
                                        <button className="btn-primary edit-button" onClick={(event) => {
                                            event.stopPropagation();
                                            navigate(`/journeys/${journeyId}/edit`);
                                        }}><FaPen />{" "}{t("Edit")}</button>
                                        <button className="btn-danger" disabled={request.pending !== null} aria-busy={request.pending === journeyId} data-pending={request.pending === journeyId} onClick={(event) => {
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

    function toggleSearch() {
        if (searchOpen) {
            setSearch("");
            setSearchOpen(false);
            searchToggle.current?.focus();
            return;
        }
        flushSync(() => setSearchOpen(true));
        searchInput.current?.focus();
    }

    const journeyTitle = (
        <span className="journey-page-heading">
            <span>{t("My Journeys")}</span>
            <button type="button" className="journey-search-toggle" ref={searchToggle}
                aria-label={t(searchOpen ? "Close journey search" : "Search by journey name")}
                aria-expanded={searchOpen} aria-controls="journey-name-search" onClick={toggleSearch}>
                {searchOpen ? <FiX aria-hidden="true" /> : <FiSearch aria-hidden="true" />}
            </button>
        </span>
    );

    const newJourneyButton = (
        <button
            type="button"
            className="create-journey-bttn"
            onClick={() => navigate("/journeys/createjourney")}
        >
            <FaPlus aria-hidden="true" />{" "}{t("New Journey")}</button>
    );

    return (
        <AppLayout title={journeyTitle} mobileTitleActions={newJourneyButton}>
            <div className="page-container">
                <div className="journey-toolbar">
                    {newJourneyButton}

                    <div className="journey-filters" aria-label={t("Filter journeys by status")}>
                        {["All", "Ongoing", "Upcoming", "Past"].map((filter) => (
                            <button
                                key={t(filter)}
                                type="button"
                                className={activeFilter === filter ? "active" : ""}
                                aria-pressed={activeFilter === filter}
                                onClick={() => setActiveFilter(filter)}
                            >
                                {t(filter)}
                                <span>{filterCounts[filter]}</span>
                            </button>
                        ))}
                    </div>
                </div>

                <label id="journey-name-search" className="journey-name-search" data-open={searchOpen || Boolean(search)}>
                    <FiSearch aria-hidden="true" />
                    <input ref={searchInput} type="search" value={search} onChange={(event) => setSearch(event.target.value)}
                        aria-label={t("Search by journey name")} placeholder={t("Search by journey name")}
                        onKeyDown={(event) => {
                            if (event.key !== "Escape" || !searchToggle.current?.offsetWidth) return;
                            event.preventDefault();
                            setSearch("");
                            setSearchOpen(false);
                            searchToggle.current.focus();
                        }} />
                </label>

                {visibleJourneys.length > 0 ? (
                    <div className="journey-list">
                        {visibleJourneys.map((journey) => renderJourneyCard(journey, journey.receivedShare))}
                    </div>
                ) : (
                    <div className="journey-empty-state" role="status">
                        {t("There are no journeys matching this filter.")}
                    </div>
                )}
            </div>
        </AppLayout>
    );
}

export default JourneyPage;
