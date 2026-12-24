import usePendingAction from "../hooks/usePendingAction";
import { getLocale, t } from "../i18n/language";
import MoneyInput from "../components/MoneyInput";
import { formatAmount, formatMoney, equalShare } from "../utils/money";
import { indexTransactions, searchTransactions } from "../utils/transactionSearch";
import { FiPlus, FiSearch, FiX } from "react-icons/fi";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { createTransaction, deleteTransaction, getCategorySummary, getTransactions, updateTransaction } from "../services/transactionService";
import { getJourneyById } from "../services/journeyService";
import { getJourneyParticipants } from "../services/journeyShareService";
import { getJourneyBalance } from "../services/balanceService";
import { getCurrentUser } from "../services/settlementService";
import "../styles/TransactionPage.css";
import "../styles/Common.css";
import AppLayout from "../components/AppLayout";
import JourneyRoute from "../components/JourneyRoute";
import TransactionHistoryDialog from "../components/TransactionHistoryDialog";
import JourneyAnalysis from "../components/JourneyAnalysis";
import TripBalanceModal from "../components/TripBalanceModal";

import {
    FaHistory,
    FaBalanceScale,
    FaChartPie,
    FaCar,
    FaHotel,
    FaUtensils,
    FaGamepad,
    FaShoppingBag,
    FaShieldAlt,
    FaEllipsisH,
    FaEllipsisV,
    FaCalendarAlt,
    FaRegUser,
    FaWallet,
    FaUsers,
    FaGift,
    FaRegStickyNote
} from "react-icons/fa";

function SummaryAmount({ amount, currency, tone }) {
    const valueRef = useRef(null);
    const amountRef = useRef(null);
    const text = formatAmount(amount, currency);

    useLayoutEffect(() => {
        const value = valueRef.current;
        function fit() {
            if (!value.clientWidth) return;

            value.style.removeProperty("font-size");
            value.style.whiteSpace = "nowrap";
            const baseSize = Number.parseFloat(getComputedStyle(value).fontSize);
            const amountWidth = amountRef.current.getBoundingClientRect().width;
            const fullWidth = value.firstElementChild.getBoundingClientRect().width;
            value.style.removeProperty("white-space");

            const fullSize = Math.floor(baseSize * value.clientWidth / fullWidth);
            const amountSize = Math.floor(baseSize * value.clientWidth / amountWidth);
            const fittedSize = Math.min(baseSize, Math.max(12, fullSize >= 16 ? fullSize : amountSize));
            value.style.fontSize = `${fittedSize}px`;
        }

        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(value);
        return () => observer.disconnect();
    }, [text, currency]);

    return (
        <div className={`summary-value${tone ? ` ${tone}` : ""}`} ref={valueRef}>
            <span><span ref={amountRef}>{text}</span>{currency && <> {currency}</>}</span>
        </div>
    );
}

const splitMethods = {
    EQUAL: "Split equally",
    EXACT: "Split by exact amounts",
    TREAT: "Treat the group",
};
const sharingModes = [
    ["NONE", "Not split", FaWallet],
    ["SPLIT", "Split", FaUsers],
    ["TREAT", splitMethods.TREAT, FaGift],
];

function TransactionFieldCaption({ icon, tone, children }) {
    return (
        <span className="transaction-field-caption">
            <span className={`transaction-field-icon ${tone}`} aria-hidden="true">{icon}</span>
            {children}
        </span>
    );
}

function ExpenseSharingFields({
    prefix, splitType, payerId, participants, onModeChange, onPayerChange, onSplitChange,
    hostId, onHostChange, individualPayments, onIndividualPaymentsChange,
}) {
    const mode = ["EQUAL", "EXACT", "SELF_PAID"].includes(splitType) ? "SPLIT" : splitType;

    const payerSelection = splitType === "SELF_PAID" ? "self" : individualPayments != null ? "multiple" : payerId ?? "";

    function changePayer(value) {
        if (value === "self") {
            onSplitChange("SELF_PAID");
            return;
        }
        if (splitType === "SELF_PAID") onSplitChange("EQUAL");
        onIndividualPaymentsChange(value === "multiple" ? individualPayments ?? {} : null);
        if (value !== "multiple") onPayerChange(value);
    }

    return (
        <>
            {participants.length > 1 && <div className="transaction-type-selector expense-sharing-selector" role="group" aria-label={t("Expense sharing")}>
                {sharingModes.map(([value, label, Icon]) => (
                    <button key={value} type="button" aria-pressed={mode === value}
                        className={mode === value ? "active" : undefined}
                        data-sharing-mode={value}
                        onClick={() => onModeChange(value)}>
                        <Icon aria-hidden="true" />
                        <span>{t(label)}</span>
                    </button>
                ))}
            </div>}
            <div className="edit-split-settings">
                <label htmlFor={`${prefix}-sharing-payer`}>
                    <TransactionFieldCaption icon={<FaRegUser />} tone="field-blue">{t("Paid by")}</TransactionFieldCaption>
                    <select id={`${prefix}-sharing-payer`} value={payerSelection}
                        onChange={(event) => changePayer(event.target.value)}>
                        <option value="">{t("Select payer")}</option>
                        {mode === "SPLIT" && <>
                            <option value="multiple">{t("Multiple people paid")}</option>
                            <option value="self">{t("Everyone paid their share")}</option>
                        </>}
                        {participants.map(({ userId, firstName, lastName }) => (
                            <option key={userId} value={userId}>{firstName} {lastName}</option>
                        ))}
                    </select>
                </label>
                {mode === "TREAT" && (
                    <label htmlFor={`${prefix}-treat-host`}>{t("Who covers the cost?")}<select id={`${prefix}-treat-host`} value={hostId}
                            onChange={(event) => onHostChange(event.target.value)}>
                            <option value="">{t("Same as payer")}</option>
                            {participants.map(({ userId, firstName, lastName }) => (
                                <option key={userId} value={userId}>{firstName} {lastName}</option>
                            ))}
                        </select>
                    </label>
                )}
                {mode === "SPLIT" && (
                    <label htmlFor={`${prefix}-sharing-method`}>{t("Split method")}<select id={`${prefix}-sharing-method`} value={splitType === "SELF_PAID" ? "EQUAL" : splitType} disabled={splitType === "SELF_PAID"}
                            onChange={(event) => onSplitChange(event.target.value)}>
                            <option value="EQUAL">{t(splitMethods.EQUAL)}</option>
                            <option value="EXACT">{t(splitMethods.EXACT)}</option>
                        </select>
                    </label>
                )}
            </div>
        </>
    );
}

function IndividualPaymentFields({ payments, onChange, people, currency }) {
    if (payments == null) return null;
    return (
        <fieldset className="individual-payment-fields">
            <legend>{t("Amount each person paid at the time")}</legend>
            {people.map(({ userId, firstName, lastName }) => (
                <label key={userId}>
                    {firstName} {lastName}
                    <MoneyInput currency={currency} min="0" value={payments[userId] ?? ""}
                        onChange={(event) => onChange({ ...payments, [userId]: event.target.value })} />
                </label>
            ))}
        </fieldset>
    );
}

function treatedGroupText(transaction) {
    const host = transaction.splits?.[0];
    if (host) {
        const hostName = [host.firstName, host.lastName].filter(Boolean).join(" ") || host.email;
        return t("{host} treated the group. {payer} paid upfront.", { host: hostName, payer: transaction.paidByName || t("The payer") });
    }
    return transaction.paidByName
        ? t("{payer} treated the group.", { payer: transaction.paidByName })
        : t("This expense was a group treat.");
}


function TransactionPage() {
    const request = usePendingAction();
    const [transactions, setTransactions] = useState([]);
    const { journeyId } = useParams();
    const location = useLocation();
    const [search, setSearch] = useState(null);
    const searchInput = useRef(null);
    const searchToggle = useRef(null);
    const searchOpen = search?.locationKey === location.key && search.open;
    const query = searchOpen ? search.query : "";
    const deferredSearch = useDeferredValue(search);
    const effectiveQuery = query.trim() && deferredSearch?.locationKey === location.key ? deferredSearch.query : "";
    const locale = getLocale();
    const searchIndex = useMemo(() => indexTransactions(transactions, locale), [transactions, locale]);
    const visibleTransactions = useMemo(
        () => effectiveQuery.trim() ? searchTransactions(searchIndex, effectiveQuery) : transactions,
        [effectiveQuery, searchIndex, transactions]
    );

    function updateSearch(query, open = true) {
        setSearch({ locationKey: location.key, open, query });
    }

    function toggleSearch() {
        if (searchOpen) {
            updateSearch("", false);
            return;
        }
        flushSync(() => updateSearch(""));
        searchInput.current?.focus();
    }

    const [transactionAccess, setTransactionAccess] = useState(null);
    const [actionMenu, setActionMenu] = useState(null);
    const [transactionDetails, setTransactionDetails] = useState(null);
    const [transactionLoadError, setTransactionLoadError] = useState("");
    const [analysisJourneyId, setAnalysisJourneyId] = useState(null);
    const [historyTarget, setHistoryTarget] = useState(null);
    const [dismissedHistoryKey, setDismissedHistoryKey] = useState(null);
    const actionMenuRef = useRef(null);
    const detailsDialogRef = useRef(null);
    const detailsTriggerRef = useRef(null);
    const canEditTransactions = transactionAccess?.journeyId === journeyId
        && ["OWNER", "EDIT"].includes(transactionAccess.permission);
    const focusTransactionId = location.state?.focusTransactionId;
    const deletedTransactionMessage = location.state?.deletedTransactionMessage;
    const transactionFocusKey = focusTransactionId == null ? null : location.key;
    const [loadedTransactionFocusKey, setLoadedTransactionFocusKey] = useState(null);
    const [journeyName, setJourneyName] = useState("");
    const [journeyRoute, setJourneyRoute] = useState(null);
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    
    
    const navigate = useNavigate();

    const [currency, setCurrency] = useState("");
    const [transactionDate, setTransactionDate] = useState("");

    const [category, setCategory] = useState("");
    const [description, setDescription] = useState("...");
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(
        Boolean(location.state?.openBalanceModal)
    );
    const [balanceInitialTab, setBalanceInitialTab] = useState(
        location.state?.balanceTab || "balance"
    );
    const [focusLoanId, setFocusLoanId] = useState(location.state?.focusLoanId ?? null);
    const [focusPaymentId, setFocusPaymentId] = useState(location.state?.focusPaymentId ?? null);
    const [notificationActions, setNotificationActions] = useState([]);
    const tripActionCount = notificationActions.filter(
        (item) => String(item.journeyId) === String(journeyId)
    ).length;
    useEffect(() => {
        if (!location.state?.openBalanceModal) return;
        setFocusPaymentId(location.state.focusPaymentId ?? null);
        setFocusLoanId(location.state.focusLoanId ?? null);
        setBalanceInitialTab(location.state.balanceTab || "balance");
        setIsBalanceModalOpen(true);
    }, [location.key, location.state]);
    const [newTransactionType, setNewTransactionType] = useState("EXPENSE");
    const [newTransactionAmount, setNewTransactionAmount] = useState("");

    const [editingTransactionId, setEditingTransactionId] = useState(null);
    const [editCurrency, setEditCurrency] = useState("");
    const [editTransactionDate, setEditTransactionDate] = useState("");
    const [editCategory, setEditCategory] = useState("");
    const [editDescription, setEditDescription] = useState("");
    const [editDepositAmount, setEditDepositAmount] = useState("");
    const [editExpenseAmount, setEditExpenseAmount] = useState("");
    const [editingSplitConfiguration, setEditingSplitConfiguration] =
    useState({
        paidByUserId: null,
        splitType: "NONE",
        splits: [],
    });
    
    const [defaultCurrency, setDefaultCurrency] = useState("USD");

    const [categorySummary, setCategorySummary] = useState([]);
    const [participants, setParticipants] = useState([]);
    const [journeyBalance, setJourneyBalance] = useState(null);
    const [balanceLoading, setBalanceLoading] = useState(true);
    const [balanceError, setBalanceError] = useState("");

    const [newPayments, setNewPayments] = useState(null);
    const [editPayments, setEditPayments] = useState(null);
    const [treatHostId, setTreatHostId] = useState("");
    const [editTreatHostId, setEditTreatHostId] = useState("");
    const [paidByUserId, setPaidByUserId] = useState("");
    const [splitType, setSplitType] = useState("NONE");
    const [selectedParticipantIds, setSelectedParticipantIds] = useState([]);
    const [exactSplitAmounts, setExactSplitAmounts] = useState({});
    const [shouldSplit, setShouldSplit] = useState(false);

    useEffect(() => {
        const token = localStorage.getItem('authToken');
        if (!token) {
            navigate("/login");
            return;
        }

        let cancelled = false;
        async function loadTransactions() {
            try {

                const journey = await getJourneyById(journeyId);
                if (cancelled) return;
                setJourneyName(journey.journeyName);
                setJourneyRoute({ journeyId, origin: journey.originCountry, destination: journey.destinationCountry });
                setFromDate(journey.fromDate);
                setToDate(journey.toDate);
                setCurrency(journey.defaultCurrency);

                const transactionData = await getTransactions(journeyId).catch((error) => {
                    if (!cancelled) setTransactionLoadError(error.message);
                    return null;
                });
                if (cancelled) return;
                if (!transactionData) {
                    setTransactions([]);
                    setLoadedTransactionFocusKey(null);
                    return;
                }
                setTransactionLoadError("");
                transactionData.sort((a, b) => new Date(b.transactionDate) - new Date(a.transactionDate));

                setTransactions(transactionData);
                setLoadedTransactionFocusKey(transactionFocusKey);

                const summaryData = await getCategorySummary(journeyId);
                setCategorySummary(summaryData);

                const [participantData, currentUser] = await Promise.all([
                    getJourneyParticipants(journeyId),
                    getCurrentUser().catch(() => null),
                ]);
                if (cancelled) return;
                setParticipants(participantData);
                const member = participantData.find((participant) =>
                    (currentUser?.id != null && String(participant.userId) === String(currentUser.id))
                    || (currentUser?.email && participant.email === currentUser.email));
                setTransactionAccess({ journeyId, permission: member?.permission ?? member?.role, userId: member?.userId });

                await refreshJourneyBalance();

            } catch (error) {
                if (cancelled) return;
                localStorage.removeItem("authToken");
                navigate("/login");
            }
        }

        loadTransactions();

        return () => { cancelled = true; };
    }, [journeyId, navigate, transactionFocusKey]);

    useEffect(() => {
        setActionMenu(null);
        setTransactionDetails(null);
    }, [journeyId]);

    useEffect(() => {
        if (!actionMenu) return;
        function closeOutside(event) {
            if (!actionMenu.trigger.contains(event.target)
                && !actionMenuRef.current?.contains(event.target)) setActionMenu(null);
        }
        function closeOnEscape(event) {
            if (event.key !== "Escape") return;
            setActionMenu(null);
            actionMenu.trigger.focus();
        }
        function closeOnScroll(event) {
            if (!(event.target instanceof Node) || !actionMenuRef.current?.contains(event.target)) {
                setActionMenu(null);
            }
        }
        function closeOnResize() { setActionMenu(null); }
        document.addEventListener("pointerdown", closeOutside);
        document.addEventListener("keydown", closeOnEscape);
        window.addEventListener("scroll", closeOnScroll, true);
        window.addEventListener("resize", closeOnResize);
        const focusTarget = actionMenuRef.current?.querySelector("button") ?? actionMenuRef.current;
        focusTarget?.focus({ preventScroll: true });
        return () => {
            document.removeEventListener("pointerdown", closeOutside);
            document.removeEventListener("keydown", closeOnEscape);
            window.removeEventListener("scroll", closeOnScroll, true);
            window.removeEventListener("resize", closeOnResize);
        };
    }, [actionMenu]);

    useEffect(() => {
        if (transactionDetails && !detailsDialogRef.current.open) {
            detailsDialogRef.current.showModal();
        }
    }, [transactionDetails]);

    function toggleTransactionActions(event, transaction, kind = "actions") {
        if (actionMenu?.transaction.id === transaction.id && actionMenu.kind === kind) {
            setActionMenu(null);
            return;
        }
        const trigger = event.currentTarget;
        const rect = trigger.getBoundingClientRect();
        const width = Math.min(kind === "treat" ? 240 : 160, window.innerWidth - 16);
        const spaceBelow = window.innerHeight - rect.bottom - 16;
        const spaceAbove = rect.top - 16;
        const opensUp = spaceBelow < 144 && spaceAbove > spaceBelow;
        setActionMenu({
            trigger,
            transaction,
            kind,
            style: {
                left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)),
                width,
                maxHeight: Math.max(0, opensUp ? spaceAbove : spaceBelow),
                ...(opensUp ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
            },
        });
    }

    useEffect(() => {
        if (!transactionFocusKey || loadedTransactionFocusKey !== transactionFocusKey) return;
        const row = document.getElementById(`transaction-${focusTransactionId}`);
        if (!row) return;

        row.scrollIntoView({ block: "center", inline: "nearest" });
        row.focus({ preventScroll: true });
        row.classList.add("transaction-row-highlight");
        const timer = window.setTimeout(() => row.classList.remove("transaction-row-highlight"), 2500);
        return () => {
            window.clearTimeout(timer);
            row.classList.remove("transaction-row-highlight");
        };
    }, [focusTransactionId, loadedTransactionFocusKey, transactionFocusKey]);

    useEffect(() => {
        if (editingTransactionId === null && !isAddModalOpen && !isBalanceModalOpen) {
            return;
        }

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        function handleKeyDown(event) {
            if (event.key === "Escape" && !document.querySelector(".balance-report-dialog[open]")) {
                if (isBalanceModalOpen) {
                    setIsBalanceModalOpen(false);
                    setBalanceInitialTab("balance");
                } else if (isAddModalOpen) {
                    closeAddTransactionModal();
                } else {
                    closeEditModal();
                }
            }
        }

        window.addEventListener("keydown", handleKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [editingTransactionId, isAddModalOpen, isBalanceModalOpen]);

    async function refreshCategorySummary() {
        const summaryData = await getCategorySummary(journeyId);
        setCategorySummary(summaryData);
    }

    async function refreshJourneyBalance() {
        try {
            setBalanceLoading(true);
            setBalanceError("");

            const balanceData = await getJourneyBalance(journeyId);
            setJourneyBalance(balanceData);
        } catch (error) {
            console.error("Load journey balance failed:", error);
            setBalanceError(t("Balance could not be loaded."));
        } finally {
            setBalanceLoading(false);
        }
    }

    async function openBalanceModal() {
        setFocusPaymentId(null);
        setBalanceInitialTab("balance");
        setIsBalanceModalOpen(true);
        await refreshJourneyBalance();
    }

    async function handleLogout(event) {
        localStorage.removeItem('authToken');
        navigate("/login");
    }

    function toggleParticipant(userId) {
        setSelectedParticipantIds((currentIds) => {
            if (currentIds.includes(userId)) {
                return currentIds.filter((id) => id !== userId);
            }

            return [...currentIds, userId];
        });
    }

    function selectAllParticipants() {
        setSelectedParticipantIds(
            participants.map((participant) => participant.userId)
        );
    }

    function clearSplitConfiguration() {
        setSplitType("NONE");
        setTreatHostId("");
        setNewPayments(null);
        setSelectedParticipantIds([]);
        setExactSplitAmounts({});
    }

    function changeNewSharingMode(mode) {
        if (mode !== "SPLIT") setNewPayments(null);
        setShouldSplit(mode !== "NONE");
        if (mode === "NONE") {
            clearSplitConfiguration();
        } else if (mode === "TREAT") {
            setSplitType("TREAT");
        } else if (splitType === "NONE" || splitType === "TREAT") {
            setSplitType("EQUAL");
            if (selectedParticipantIds.length === 0) selectAllParticipants();
        }
    }

    function resetCreateTransactionForm() {
        setNewTransactionType("EXPENSE");
        setNewTransactionAmount("");
        setDescription("");
        setTransactionDate("");
        setCategory("");
        setShouldSplit(false);
        setPaidByUserId(transactionAccess?.userId ?? "");
        clearSplitConfiguration();
    }

    function openAddTransactionModal() {
        const now = new Date();
        const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);

        resetCreateTransactionForm();
        setTransactionDate(localTime.toISOString().slice(0, 16));
        setIsAddModalOpen(true);
    }

    function closeAddTransactionModal(saved = false) {
        if (saved !== true && request.action.current !== null) return;
        setIsAddModalOpen(false);
        resetCreateTransactionForm();
    }

    async function handleCreateTransaction(event) {
        event.preventDefault();

        const amount = Number(newTransactionAmount);
        const type = newTransactionType;

        if (newTransactionAmount === "" || !Number.isFinite(amount) || amount <= 0) {
            alert(t("❗ Please enter an amount greater than zero."));
            return;
        }

        if (type === "EXPENSE" && shouldSplit) {
            if (splitType !== "SELF_PAID" && newPayments == null && paidByUserId === "") {
                alert(t("❗ Please select who paid for this expense."));
                return;
            }

            if (splitType !== "TREAT" && selectedParticipantIds.length === 0) {
                alert(t("❗ Please select at least one participant."));
                return;
            }

            if (splitType === "EXACT") {
                const hasInvalidShare = selectedParticipantIds.some(
                    (userId) => Number(exactSplitAmounts[userId]) <= 0
                );

                if (hasInvalidShare) {
                    alert(t("❗ Every custom amount must be greater than zero."));
                    return;
                }

                const expenseCents = Math.round(amount * 100);
                const splitCents = selectedParticipantIds.reduce(
                    (total, userId) =>
                        total + Math.round(Number(exactSplitAmounts[userId]) * 100),
                    0
                );

                if (splitCents !== expenseCents) {
                    alert(t("❗ Custom amounts must add up to the expense amount."));
                    return;
                }
            }
        }

        const splits =
            type === "EXPENSE" && shouldSplit && splitType === "TREAT" && treatHostId
                ? [{ userId: Number(treatHostId) }]
                : type === "EXPENSE" && shouldSplit && splitType !== "TREAT"
                ? selectedParticipantIds.map((userId) => ({
                    userId,
                    paidAmount: newPayments == null ? null : Number(newPayments[userId] || 0),
                    shareAmount:
                        splitType === "EXACT"
                            ? Number(exactSplitAmounts[userId])
                            : null,
                }))
                : [];

        const transactionRequest = {
            amount,
            description,
            currency,
            type,
            transactionDate,
            category,
            paidByUserId:
                type === "EXPENSE" && splitType !== "SELF_PAID" && newPayments == null && paidByUserId !== ""
                    ? Number(paidByUserId)
                    : null,
            splitType:
                type === "EXPENSE" && shouldSplit
                    ? splitType
                    : "NONE",
            splits,
        };

        if (!request.start("create")) return;
        try {
            const newTransaction = await createTransaction(journeyId, transactionRequest);
            const updatedTransactions = [newTransaction, ...transactions].sort(
                (a, b) => new Date(b.transactionDate) - new Date(a.transactionDate)
            );

            setTransactions(updatedTransactions);
            await Promise.allSettled([refreshCategorySummary(), refreshJourneyBalance()]);
            closeAddTransactionModal(true);
            alert(t("✅ Transaction added successfully!"));
        } catch (error) {
            console.error("Create transaction failed:", error);
            alert(`❗ ${error.message || t("Failed to create transaction")}`);
        } finally {
            request.finish();
        }
    }

    async function handleDeleteTransaction(transactionId) {
        const confirmed = confirm(t("🗑️ Are you sure you want to delete this transaction?"));
        if (!confirmed) {
            return
        }

        if (!request.start("delete")) return;
        try {
            await deleteTransaction(journeyId, transactionId);
            setActionMenu(null);
            setTransactions(transactions.filter(transaction => transaction.id !== transactionId));

            await Promise.allSettled([refreshCategorySummary(), refreshJourneyBalance()]);

            alert(t("✅ Transaction deleted successfully!"));
        } catch (error) {
            alert(t("❌ Delete failed! Please try again."));
        } finally {
            request.finish();
        }


    }

    function closeEditModal(saved = false) {
        if (saved !== true && request.action.current !== null) return;
        setEditingTransactionId(null);
    }

    function handleEditTransaction(transaction) {
        let deposit = "";
        let expense = "";
        if (transaction.type === "DEPOSIT") {
            deposit = transaction.amount;
        } else if (transaction.type === "EXPENSE") {
            expense = transaction.amount;
        }
        setEditingTransactionId(transaction.id);
        setEditCurrency(transaction.currency);
        setEditTransactionDate(transaction.transactionDate);
        setEditCategory(transaction.category);
        setEditDescription(transaction.description);
        setEditDepositAmount(deposit);
        setEditExpenseAmount(expense);
        setEditPayments(transaction.splits?.some((split) => split.paidAmount != null)
            ? Object.fromEntries(transaction.splits.map((split) => [split.userId, split.paidAmount]))
            : null);
        setEditTreatHostId(transaction.splitType === "TREAT" ? transaction.splits?.[0]?.userId ?? "" : "");
        setEditingSplitConfiguration({
            paidByUserId: transaction.paidByUserId || transaction.createdByUserId || "",
            splitType: transaction.splitType || "NONE",
            splits: (transaction.splitType === "TREAT" ? [] : transaction.splits || []).map((split) => ({
                userId: split.userId,
                shareAmount: split.shareAmount,
            })),
        });
    }

    function changeEditSharingMode(mode) {
        if (mode !== "SPLIT") setEditPayments(null);
        setEditingSplitConfiguration((current) => {
            if (mode === "NONE") {
                return {
                    paidByUserId: current.paidByUserId,
                    splitType: "NONE",
                    splits: [],
                };
            }

            if (mode === "TREAT") return { ...current, splitType: "TREAT" };
            if (["EQUAL", "EXACT", "SELF_PAID"].includes(current.splitType)) return current;

            return {
                paidByUserId: current.paidByUserId || "",
                splitType: "EQUAL",
                splits: current.splits.length > 0
                    ? current.splits
                    : participants.map((participant) => ({
                        userId: participant.userId,
                        shareAmount: "",
                    })),
            };
        });
    }

    function toggleEditParticipant(userId) {
        setEditingSplitConfiguration((current) => {
            const isSelected = current.splits.some((split) => split.userId === userId);

            return {
                ...current,
                splits: isSelected
                    ? current.splits.filter((split) => split.userId !== userId)
                    : [...current.splits, { userId, shareAmount: "" }],
            };
        });
    }

    function selectAllEditParticipants() {
        setEditingSplitConfiguration((current) => ({
            ...current,
            splits: participants.map((participant) => {
                const existingSplit = current.splits.find(
                    (split) => split.userId === participant.userId
                );

                return existingSplit || {
                    userId: participant.userId,
                    shareAmount: "",
                };
            }),
        }));
    }

    function updateEditExactAmount(userId, shareAmount) {
        setEditingSplitConfiguration((current) => ({
            ...current,
            splits: current.splits.map((split) =>
                split.userId === userId
                    ? { ...split, shareAmount }
                    : split
            ),
        }));
    }

    async function handleSaveTransaction(transactionId) {
        const confirmed = confirm(t("Save changes to this transaction?"));

        if (!confirmed) {
            return;
        }

        const hasBudget = editDepositAmount !== "";
        const hasExpense = editExpenseAmount !== "";

        if (hasBudget && hasExpense) {
            alert(t("❗ Please enter either Budget or Expense, not both."));
            return;
        }

        if (!hasBudget && !hasExpense) {
            alert(t("❗ Please enter a Budget or Expense amount."));
            return;
        }

        let amount;
        let type;

        if (editDepositAmount !== "") {
            amount = Number(editDepositAmount);
            type = "DEPOSIT";
        } else if (editExpenseAmount !== "") {
            amount = Number(editExpenseAmount);
            type = "EXPENSE";
        }

        if (amount < 0) {
            alert(t("Please type a positive number"));
            return;
        }

        const hasSplit =
            type === "EXPENSE"
            && editingSplitConfiguration.splitType !== "NONE";

        if (hasSplit && editingSplitConfiguration.splitType !== "SELF_PAID" && editPayments == null && editingSplitConfiguration.paidByUserId === "") {
            alert(t("❗ Please select who paid for this expense."));
            return;
        }

        if (hasSplit && editingSplitConfiguration.splitType !== "TREAT" && editingSplitConfiguration.splits.length === 0) {
            alert(t("❗ Please select at least one participant."));
            return;
        }

        if (hasSplit && editingSplitConfiguration.splitType === "EXACT") {
            const hasInvalidShare = editingSplitConfiguration.splits.some(
                (split) => Number(split.shareAmount) <= 0
            );

            if (hasInvalidShare) {
                alert(t("❗ Every custom amount must be greater than zero."));
                return;
            }

            const expenseCents = Math.round(Number(amount) * 100);
            const splitCents = editingSplitConfiguration.splits.reduce(
                (total, split) => total + Math.round(Number(split.shareAmount) * 100),
                0
            );

            if (splitCents !== expenseCents) {
                alert(t("❗ Custom amounts must add up to the expense amount."));
                return;
            }
        }

        if (!request.start("edit")) return;
        try {
            const normalizedSplits = hasSplit && editingSplitConfiguration.splitType === "TREAT" && editTreatHostId
                ? [{ userId: Number(editTreatHostId) }]
                : hasSplit && editingSplitConfiguration.splitType !== "TREAT"
                ? editingSplitConfiguration.splits.map((split) => ({
                    userId: split.userId,
                    paidAmount: editPayments == null ? null : Number(editPayments[split.userId] || 0),
                    shareAmount:
                        editingSplitConfiguration.splitType === "EXACT"
                            ? Number(split.shareAmount)
                            : null,
                }))
                : [];

            const transactionRequest = {
            amount,
            description: editDescription,
            currency: editCurrency,
            type,
            transactionDate: editTransactionDate,
            category: editCategory,
            paidByUserId:
                type === "EXPENSE" && editingSplitConfiguration.splitType !== "SELF_PAID" && editPayments == null
                    && editingSplitConfiguration.paidByUserId !== ""
                    ? Number(editingSplitConfiguration.paidByUserId)
                    : null,

            splitType:
                hasSplit
                    ? editingSplitConfiguration.splitType
                    : "NONE",

            splits: normalizedSplits,
        };

        const updatedTransaction = await updateTransaction(
            journeyId,
            transactionId,
            transactionRequest
        );
            setTransactions(transactions.map(t => t.id === transactionId ? updatedTransaction : t));

            await Promise.allSettled([refreshCategorySummary(), refreshJourneyBalance()]);

            closeEditModal(true);
            setCategory("");
            alert(t("✅ Changes saved successfully!"))
        } catch (error) {
            console.error("Save transaction failed:", error);
            alert(`❗ ${error.message || t("Save transaction failed")}`);
        } finally {
            request.finish();
        }
    }

    const totalDeposit = transactions.filter(t => t.type === "DEPOSIT").reduce((sum, t) => sum + Number(t.amount), 0);
    const totalExpense = transactions.filter(t => t.type === "EXPENSE").reduce((sum, t) => sum + Number(t.amount), 0);
    const balance = totalDeposit - totalExpense;

    function formatDate(dateString) {
        return new Date(dateString).toLocaleString(getLocale());
    }

    function getAmountClass(amount, isCurrentType) {
        if (!isCurrentType || Number(amount) === 0) {
            return "text-muted";
        }

        return isCurrentType === "DEPOSIT" ? "deposit-color" : "expense-color";
    }

    const countryCurrencies = {
    "Argentina": "ARS",
    "Australia": "AUD",
    "Austria": "EUR",
    "Belgium": "EUR",
    "Brazil": "BRL",
    "Canada": "CAD",
    "Chile": "CLP",
    "China": "CNY",
    "Colombia": "COP",
    "Czech Republic": "CZK",
    "Denmark": "DKK",
    "Egypt": "EGP",
    "Finland": "EUR",
    "France": "EUR",
    "Germany": "EUR",
    "Greece": "EUR",
    "Hungary": "HUF",
    "Iceland": "ISK",
    "India": "INR",
    "Indonesia": "IDR",
    "Ireland": "EUR",
    "Italy": "EUR",
    "Japan": "JPY",
    "Malaysia": "MYR",
    "Maldives": "MVR",
    "Mexico": "MXN",
    "Morocco": "MAD",
    "New Zealand": "NZD",
    "Norway": "NOK",
    "Philippines": "PHP",
    "Portugal": "EUR",
    "Qatar": "QAR",
    "Russia": "RUB",
    "Saudi Arabia": "SAR",
    "Singapore": "SGD",
    "South Africa": "ZAR",
    "South Korea": "KRW",
    "Spain": "EUR",
    "Sweden": "SEK",
    "Switzerland": "CHF",
    "Taiwan": "TWD",
    "Thailand": "THB",
    "Turkey": "TRY",
    "United Arab Emirates": "AED",
    "United Kingdom": "GBP",
    "United States": "USD",
    "Vietnam": "VND"
    };

    function getCategoryIcon(category) {
        switch (category) {
            case "TRANSPORTATION":
                return <FaCar />;
            case "ACCOMMODATION":
                return <FaHotel />;
            case "FOOD":
                return <FaUtensils />;
            case "ENTERTAINMENT":
                return <FaGamepad />;
            case "SHOPPING":
                return <FaShoppingBag />;
            case "INSURANCE":
                return <FaShieldAlt />;
            default:
                return <FaEllipsisH />;
        }
    }

    const allCategories = [
    "TRANSPORTATION",
    "ACCOMMODATION",
    "FOOD",
    "ENTERTAINMENT",
    "SHOPPING",
    "INSURANCE",
    "OTHER"
    ];

    const completedCategorySummary = allCategories.map((category) => {
        const found = categorySummary.find((item) => item.category === category);

        return {
            category: category,
            totalExpense: found ? found.totalExpense : 0,
            percentage: found ? found.percentage : 0
        };
    });

    function DisplayDate(date, monthStyle = "long") {
        if (!date) return "";
        const dateString = date;

        // Split by parts so it parses exactly as written (Year-Month-Day)
        const [year, month, day] = dateString.split("-");
        const dateObj = new Date(Date.UTC(year, month - 1, day));

        // Format options: June 20, 2026
        const options = {
            year: "numeric",
            month: monthStyle,
            day: "numeric",
            timeZone: "UTC", // Prevents timezone shifts
        };

        return new Intl.DateTimeFormat(getLocale(), options).format(dateObj);
    }


    return (
        <AppLayout
        onNotificationActions={setNotificationActions}
        title={
            <span className="journey-header-title">
                <span className="journey-name">{journeyName}</span>
                <span className="journey-header-meta">
                    {journeyRoute?.journeyId === journeyId && (
                        <JourneyRoute origin={journeyRoute.origin} destination={journeyRoute.destination} />
                    )}
                    {fromDate && toDate && <span className="journey-duration">
                        <FaCalendarAlt className="journey-calendar-icon" aria-hidden="true" />
                        <span className="journey-date-long">{DisplayDate(fromDate)} – {DisplayDate(toDate)}</span>
                        <span className="journey-date-compact">{DisplayDate(fromDate, "numeric")} – {DisplayDate(toDate, "numeric")}</span>
                    </span>}
                </span>
            </span>
        }
        mobileTopActions={
            <div className="journey-mobile-tools">
                <button type="button" className="balance-trigger-button mobile-analysis-trigger" onClick={() => setAnalysisJourneyId(journeyId)}>
                    <FaChartPie aria-hidden="true" />
                    <span>{t("Analysis")}</span>
                </button>
                <button type="button" className="balance-trigger-button mobile-balance-trigger" onClick={openBalanceModal}
                    aria-label={tripActionCount > 0 ? `${t("Trip Balance")} (${tripActionCount})` : t("Trip Balance")}>
                    <FaBalanceScale aria-hidden="true" />
                    <span>{t("Balance")}</span>
                    {tripActionCount > 0 && <span className="balance-trigger-badge" aria-hidden="true">{tripActionCount}</span>}
                </button>
            </div>
        }
        headerActions={
            <div className="journey-header-tools">
                <button type="button" className="balance-trigger-button desktop-analysis-trigger" onClick={() => setAnalysisJourneyId(journeyId)}>
                    <FaChartPie aria-hidden="true" />
                    <span>{t("Analysis")}</span>
                </button>
                <button
                    type="button"
                    className="balance-trigger-button"
                    onClick={openBalanceModal}
                >
                    <FaBalanceScale aria-hidden="true" />
                    <span>{t("Trip Balance")}</span>
                    {tripActionCount > 0 && (
                        <span className="balance-trigger-badge">{tripActionCount}</span>
                    )}
                </button>
            </div>
        }
        >
        <div className="page-container">

            <div className="summary-card">
                <h2 className="summary-title">{t("Summary")}</h2>
                <div className="summary-content">
                    <div className="summary-item">
                        <div className="summary-label">{t("Journey Budget")}</div>
                        <SummaryAmount amount={totalDeposit} currency={currency} tone="totalDeposit" />
                    </div>

                    <div className="summary-item">
                        <div className="summary-label">{t("Total Expenses")}</div>
                        <SummaryAmount amount={totalExpense} currency={currency} tone="totalExpense" />
                    </div>
                    
                    <div className="summary-item summary-item-balance">
                        <div className="summary-label">{t("Remaining Balance")}</div>
                        <SummaryAmount amount={balance} currency={currency} />
                    </div>
                </div>
                
            </div>

            <div className="category-summary-card">
                <h4>{t("Category Breakdown (")}{currency})</h4>
                {completedCategorySummary.map((item) => (
                    <div key={item.category} className={`category-summary-row ${item.category.toLowerCase()}`}>
                        <div className={`category-info ${item.category.toLowerCase()}`}>
                            <span className="category-icon">
                                {getCategoryIcon(item.category)}
                            </span>
                            <span className="category-name">{(item.category === "FOOD" ? t("Food & Drinks") : item.category.charAt(0).toUpperCase() + item.category.slice(1).toLowerCase())}</span>
                        </div>

                        <div className="category-amount-percentage">

                            <span className="category-amount">
                                {formatAmount(item.totalExpense, currency)}
                            </span>

                            <span className="category-percentage">
                                {item.percentage}%
                            </span>

                        </div>

                    </div>
                ))}
            </div>

            <div className="add-transaction-toolbar">
                <div className="transaction-toolbar-heading">
                    <h2>{t("Transactions")}</h2>
                    <p>{t("Add and manage expenses or journey budgets.")}</p>
                </div>

                <div className="transaction-toolbar-actions">
                    <div id="transaction-search" className="transaction-search" data-open={searchOpen} role="search">
                        <FiSearch aria-hidden="true" />
                        <input ref={searchInput} type="search" value={query}
                            aria-label={t("Search transactions")} placeholder={t("Search transactions")}
                            onChange={(event) => updateSearch(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key !== "Escape") return;
                                updateSearch("", false);
                                if (searchToggle.current?.offsetWidth) searchToggle.current.focus();
                            }} />
                        {query && <button type="button" aria-label={t("Clear transaction search")} onClick={() => {
                            updateSearch("");
                            searchInput.current?.focus();
                        }}><FiX aria-hidden="true" /></button>}
                    </div>
                    <button type="button" className="transaction-history-button" aria-label={t("Transaction history")}
                        onClick={() => setHistoryTarget({})}>
                        <FaHistory aria-hidden="true" />
                        <span className="transaction-history-full">{t("Transaction history")}</span>
                        <span className="transaction-history-short">{t("History")}</span>
                    </button>
                    <button type="button" className="transaction-search-toggle" ref={searchToggle}
                        aria-label={t(searchOpen ? "Close transaction search" : "Search transactions")}
                        aria-expanded={Boolean(searchOpen)} aria-controls="transaction-search" onClick={toggleSearch}>
                        {searchOpen ? <FiX aria-hidden="true" /> : <FiSearch aria-hidden="true" />}
                    </button>
                    <button
                        type="button"
                        className="btn-primary add-transaction-button"
                        onClick={openAddTransactionModal}
                    >
                        <FiPlus aria-hidden="true" />{t("Add Transaction")}</button>
                </div>
            </div>

            {analysisJourneyId === journeyId && <JourneyAnalysis
                journeyId={journeyId} journeyName={journeyName} transactions={transactions}
                participants={participants} currentUserId={transactionAccess?.journeyId === journeyId ? transactionAccess.userId : null}
                defaultCurrency={currency} journeyBalance={journeyBalance} balanceLoading={balanceLoading}
                balanceError={balanceError} onClose={() => setAnalysisJourneyId(null)}
            />}

            {isBalanceModalOpen && <TripBalanceModal
                key={`${balanceInitialTab}-${focusPaymentId ?? focusLoanId ?? ""}`}
                journeyName={journeyName}
                journeyId={journeyId}
                defaultCurrency={currency}
                initialTab={balanceInitialTab}
                focusPaymentId={focusPaymentId}
                focusLoanId={focusLoanId}
                onClose={() => {
                    setIsBalanceModalOpen(false);
                    setBalanceInitialTab("balance");
                }}
                participants={participants}
                transactions={transactions}
                onTransaction={(transaction) => {
                    setIsBalanceModalOpen(false);
                    setTransactionDetails(transaction);
                }}
                journeyBalance={journeyBalance}
                balanceLoading={balanceLoading}
                balanceError={balanceError}
                refreshBalance={refreshJourneyBalance}
            />}

            {isAddModalOpen && (
                <div
                    className="transaction-modal-backdrop"
                    role="presentation"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeAddTransactionModal();
                        }
                    }}
                >
                    <form
                        className="transaction-modal"
                        onSubmit={handleCreateTransaction}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="add-transaction-title"
                    >
                        <div className="transaction-modal-header">
                            <div>
                                <p className="transaction-modal-eyebrow">{t("New transaction")}</p>
                                <h2 id="add-transaction-title">{t("Add Transaction")}</h2>
                            </div>

                            <button
                                type="button"
                                className="transaction-modal-close"
                                disabled={request.pending !== null} onClick={closeAddTransactionModal}
                                aria-label={t("Close add transaction")}
                            >
                                ×
                            </button>
                        </div>

                        <div className="transaction-modal-body">
                            <div className="edit-transaction-grid">
                                <div className="modal-form-row modal-form-row-full">
                                    <label>{t("Transaction type")}</label>
                                    <div className="transaction-type-selector">
                                        <button
                                            type="button"
                                            className={newTransactionType === "EXPENSE" ? "active" : ""}
                                            onClick={() => setNewTransactionType("EXPENSE")}
                                        >{t("Expense")}</button>
                                        <button
                                            type="button"
                                            className={newTransactionType === "DEPOSIT" ? "active" : ""}
                                            onClick={() => {
                                                setNewTransactionType("DEPOSIT");
                                                setShouldSplit(false);
                                                setPaidByUserId(transactionAccess?.userId ?? "");
                                                clearSplitConfiguration();
                                            }}
                                        >{t("Budget")}</button>
                                    </div>
                                </div>

                                <div className="modal-form-row">
                                    <label htmlFor="new-transaction-amount">
                                        <TransactionFieldCaption icon={<FaWallet />} tone={newTransactionType === "DEPOSIT" ? "deposit-color" : "expense-color"}>{t("Amount")}</TransactionFieldCaption>
                                    </label>
                                    <div className="transaction-amount-input">
                                        <span>{currency}</span>
                                        <MoneyInput
                                            id="new-transaction-amount"
                                            currency={currency}
                                            min="0.01"
                                            value={newTransactionAmount}
                                            onChange={(event) => setNewTransactionAmount(event.target.value)}
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="modal-form-row">
                                    <label htmlFor="new-transaction-currency">{t("Currency")}</label>
                                    <select id="new-transaction-currency" value={currency} disabled>
                                        <option value={currency}>{currency}</option>
                                    </select>
                                </div>

                                <div className="modal-form-row">
                                    <label htmlFor="new-transaction-date">
                                        <TransactionFieldCaption icon={<FaCalendarAlt />} tone="field-blue">{t("Date")}</TransactionFieldCaption>
                                    </label>
                                    <input
                                        id="new-transaction-date"
                                        type="datetime-local"
                                        value={transactionDate}
                                        onChange={(event) => setTransactionDate(event.target.value)}
                                        required
                                    />
                                </div>

                                <div className="modal-form-row">
                                    <label htmlFor="new-transaction-category">
                                        <TransactionFieldCaption icon={getCategoryIcon(category)} tone={(category || "OTHER").toLowerCase()}>{t("Category")}</TransactionFieldCaption>
                                    </label>
                                    <select
                                        id="new-transaction-category"
                                        value={category}
                                        onChange={(event) => setCategory(event.target.value)}
                                        required
                                    >
                                        <option value="">{t("Select category")}</option>
                                        <option value="TRANSPORTATION">{t("Transportation")}</option>
                                        <option value="ACCOMMODATION">{t("Accommodation")}</option>
                                        <option value="FOOD">{t("Food & Drinks")}</option>
                                        <option value="ENTERTAINMENT">{t("Entertainment")}</option>
                                        <option value="SHOPPING">{t("Shopping")}</option>
                                        <option value="INSURANCE">{t("Insurance")}</option>
                                        <option value="OTHER">{t("Other")}</option>
                                    </select>
                                </div>

                                <div className="modal-form-row modal-form-row-full">
                                    <label htmlFor="new-transaction-description">
                                        <TransactionFieldCaption icon={<FaRegStickyNote />} tone="field-slate">{t("Description")}</TransactionFieldCaption>
                                    </label>
                                    <input
                                        id="new-transaction-description"
                                        type="text"
                                        placeholder={t("What was this transaction for?")}
                                        value={description}
                                        onChange={(event) => setDescription(event.target.value)}
                                    />
                                </div>

                                {newTransactionType === "EXPENSE" && participants.length > 0 && (
                                    <div className="edit-split-section modal-form-row-full">
                                        <ExpenseSharingFields
                                            prefix="new"
                                            hostId={treatHostId}
                                            onHostChange={setTreatHostId}
                                            individualPayments={newPayments}
                                            onIndividualPaymentsChange={setNewPayments}
                                            splitType={shouldSplit ? splitType : "NONE"}
                                            payerId={paidByUserId}
                                            participants={participants}
                                            onModeChange={changeNewSharingMode}
                                            onPayerChange={setPaidByUserId}
                                            onSplitChange={(value) => {
                                                setSplitType(value);
                                                if (value === "SELF_PAID") setNewPayments(null);
                                                if (value === "EQUAL") setExactSplitAmounts({});
                                            }}
                                        />
                                        {shouldSplit && splitType !== "TREAT" && (
                                            <div className="edit-split-content">
                                                {newPayments != null ? (
                                                    <IndividualPaymentFields payments={newPayments} onChange={setNewPayments}
                                                        people={participants.filter(({ userId }) => selectedParticipantIds.includes(userId))} currency={currency} />
                                                ) : splitType === "SELF_PAID" ? (
                                                    <p className="split-explanation">{t("Each selected person paid their share. No repayment is due.")}</p>
                                                ) : <div className="split-explanation">
                                                    <strong>
                                                        {participants.find(
                                                            (participant) =>
                                                                participant.userId === Number(paidByUserId)
                                                        )
                                                            ? `${participants.find(
                                                                (participant) =>
                                                                    participant.userId === Number(paidByUserId)
                                                            ).firstName} ${participants.find(
                                                                (participant) =>
                                                                    participant.userId === Number(paidByUserId)
                                                            ).lastName}`.trim()
                                                            : t("The selected payer")}
                                                        { " " + t("paid {amount} upfront.", { amount: formatMoney(newTransactionAmount || 0, currency) })}
                                                    </strong>
                                                    <span>
                                                        {splitType === "EQUAL"
                                                            ? selectedParticipantIds.length > 0
                                                                ? t("{count} selected · approximately {amount} per person", { count: selectedParticipantIds.length, amount: formatMoney(Number(newTransactionAmount || 0) / selectedParticipantIds.length, currency) })
                                                                : t("Select at least one person to calculate each share.")
                                                            : t("Enter the part of the total bill each person should be responsible for.")}
                                                    </span>
                                                </div>}

                                                <div className="edit-participants-header">
                                                    <div>
                                                        <h3>{t("Who should share this expense?")}</h3>
                                                        <p>
                                                            {splitType !== "EXACT"
                                                                ? t("The total will be divided equally among the selected people.")
                                                                : t("Enter each selected person’s share of the total bill.")}
                                                        </p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="edit-include-everyone"
                                                        onClick={selectAllParticipants}
                                                    >{t("Include everyone")}</button>
                                                </div>

                                                <div className="edit-participant-list">
                                                    {participants.map((participant) => {
                                                        const isSelected = selectedParticipantIds.includes(participant.userId);
                                                        return (
                                                            <div
                                                                key={participant.userId}
                                                                className={`edit-participant-row ${isSelected ? "selected" : ""}`}
                                                            >
                                                                <label className="edit-participant-choice">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={isSelected}
                                                                        onChange={() => toggleParticipant(participant.userId)}
                                                                    />
                                                                    <span>
                                                                        <strong>
                                                                            {participant.firstName} {participant.lastName}
                                                                        </strong>
                                                                        <small>{participant.email}</small>
                                                                    </span>
                                                                </label>

                                                                {splitType === "EXACT" && isSelected && (
                                                                    <div className="edit-exact-amount">
                                                                        <span>{currency}</span>
                                                                        <MoneyInput
                                                                            currency={currency}
                                                                            min="0.01"
                                                                            value={exactSplitAmounts[participant.userId] || ""}
                                                                            onChange={(event) =>
                                                                                setExactSplitAmounts((current) => ({
                                                                                    ...current,
                                                                                    [participant.userId]: event.target.value,
                                                                                }))
                                                                            }
                                                                        />
                                                                    </div>
                                                                )}

                                                                {splitType !== "EXACT" && isSelected && (
                                                                    <div className="equal-share-amount">
                                                                        <small>{t("Share")}</small>
                                                                        <strong>
                                                                            {formatMoney(equalShare(newTransactionAmount, currency, selectedParticipantIds.length,
                                                                                selectedParticipantIds.indexOf(participant.userId)), currency)}
                                                                        </strong>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>

                                                {splitType === "EXACT" && (
                                                    <div className="edit-split-total">
                                                        <span>{t("Assigned")}</span>
                                                        <strong>
                                                            {formatMoney(selectedParticipantIds.reduce(
                                                                (total, userId) =>
                                                                    total + Number(exactSplitAmounts[userId] || 0),
                                                                0
                                                            ), currency)}
                                                            {" / "}
                                                            {formatMoney(newTransactionAmount || 0, currency)}
                                                        </strong>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="transaction-modal-footer">
                            <button
                                type="button"
                                className="cancel-button"
                                disabled={request.pending !== null} onClick={closeAddTransactionModal}
                            >{t("Cancel")}</button>
                            <button type="submit" className="save-button" disabled={request.pending !== null} aria-busy={request.pending === "create"} data-pending={request.pending === "create"}>{t("Add Transaction")}</button>
                        </div>
                    </form>
                </div>
            )}

            {transactionLoadError && <p role="alert">{transactionLoadError}</p>}
            {transactionFocusKey && loadedTransactionFocusKey === transactionFocusKey
                && dismissedHistoryKey !== transactionFocusKey
                && !transactions.some((item) => String(item.id) === String(focusTransactionId))
                && <TransactionHistoryDialog key={transactionFocusKey} journeyId={journeyId}
                    target={{ id: focusTransactionId, missing: true, deleted: deletedTransactionMessage != null,
                        message: deletedTransactionMessage }}
                    formatDate={formatDate} onClose={() => setDismissedHistoryKey(transactionFocusKey)} />}
            <div className="table-card">
                <table className="transaction-table">
                    <thead>
                        <tr>
                            <th className="fixed-col-date">{t("Date")}</th>
                            <th>{t("Category")}</th>
                            <th>{t("Description")}</th>
                            <th>{t("Budget")}</th>
                            <th>{t("Expense")}</th>
                            <th className="hide-on-mobile">{t("Currency")}</th>
                            <th>{t("Actions")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {effectiveQuery.trim() && visibleTransactions.length === 0 && (
                            <tr><td colSpan={7} className="transaction-search-empty" role="status">{t("No matching transactions.")}</td></tr>
                        )}
                        {visibleTransactions.map((transaction) => (
                            <tr key={transaction.id} id={`transaction-${transaction.id}`}
                                tabIndex={String(transaction.id) === String(focusTransactionId) ? -1 : undefined}>
                                <td className="fixed-col-date">{formatDate(transaction.transactionDate)}</td>
                                <td>{(transaction.category === "FOOD" ? t("Food & Drinks") : transaction.category.charAt(0).toUpperCase() + transaction.category.slice(1).toLowerCase())}</td>
                                <td>
                                    <div className={`transaction-description${transaction.splitType === "TREAT" ? " has-treat" : ""}`}>
                                        {transaction.description}
                                        {transaction.splitType === "TREAT" && (
                                            <button type="button" className="transaction-treat-trigger"
                                                onClick={(event) => toggleTransactionActions(event, transaction, "treat")}
                                                aria-label={t("Show who treated the group")}
                                                aria-expanded={actionMenu?.transaction.id === transaction.id && actionMenu.kind === "treat"}>
                                                <span aria-hidden="true">🎁</span>
                                            </button>
                                        )}
                                    </div>
                                </td>
                                <td className={getAmountClass(transaction.amount, transaction.type === "DEPOSIT" ? "DEPOSIT" : null)}>
                                    {transaction.type === "DEPOSIT"
                                        ? formatAmount(transaction.amount, transaction.currency)
                                        : formatAmount(0, transaction.currency)}
                                </td>
                                <td className={getAmountClass(transaction.amount, transaction.type === "EXPENSE" ? "EXPENSE" : null)}>
                                    {transaction.type === "EXPENSE"
                                        ? formatAmount(transaction.amount, transaction.currency)
                                        : formatAmount(0, transaction.currency)}
                                </td>
                                <td className="hide-on-mobile">{transaction.currency}</td>
                                <td className="action-buttons">
                                    <button
                                        type="button"
                                        className="transaction-action-trigger"
                                        onClick={(event) => toggleTransactionActions(event, transaction)}
                                        aria-label={t("Actions for transaction {id}", { id: transaction.id })}
                                        aria-expanded={actionMenu?.transaction.id === transaction.id && actionMenu.kind === "actions"}
                                        aria-controls={actionMenu?.transaction.id === transaction.id && actionMenu.kind === "actions" ? "transaction-action-panel" : undefined}
                                    >
                                        <FaEllipsisV aria-hidden="true" />
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {actionMenu && createPortal(
                <div id="transaction-action-panel" ref={actionMenuRef} style={actionMenu.style}
                    className="transaction-action-panel" role="group" tabIndex={-1}
                    aria-label={actionMenu.kind === "treat" ? t("Group treat") : t("Transaction actions")}
                    onBlur={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)
                            && event.relatedTarget !== actionMenu.trigger) setActionMenu(null);
                    }}>
                    {actionMenu.kind === "treat" ? (
                        <p className="transaction-treat-note"><FaGift aria-hidden="true" /> {treatedGroupText(actionMenu.transaction)}</p>
                    ) : <>
                    <button type="button" onClick={() => {
                        detailsTriggerRef.current = actionMenu.trigger;
                        setTransactionDetails(actionMenu.transaction);
                        setActionMenu(null);
                    }}>{t("Details")}</button>
                    {canEditTransactions && <>
                        <button type="button" onClick={() => {
                            handleEditTransaction(actionMenu.transaction);
                            setActionMenu(null);
                        }}>{t("Edit")}</button>
                        <button type="button" className="transaction-action-delete" disabled={request.pending !== null} aria-busy={request.pending === "delete"} data-pending={request.pending === "delete"} onClick={() => {
                            void handleDeleteTransaction(actionMenu.transaction.id);
                        }}>{t("Delete")}</button>
                    </>}
                    </>}
                </div>, document.body
            )}

            {transactionDetails && createPortal(
                <dialog ref={detailsDialogRef} className="transaction-details-dialog"
                    aria-labelledby="transaction-details-title"
                    onClose={() => {
                        setTransactionDetails(null);
                        detailsTriggerRef.current?.focus();
                    }}
                    onClick={(event) => {
                        if (event.target !== event.currentTarget) return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        if (event.clientX < rect.left || event.clientX >= rect.right
                            || event.clientY < rect.top || event.clientY >= rect.bottom) event.currentTarget.close();
                    }}>
                    <header className="transaction-details-heading">
                        <h2 id="transaction-details-title">{t("Transaction details")}</h2>
                        <button type="button" aria-label={t("Close details")}
                            onClick={() => detailsDialogRef.current.close()}>×</button>
                    </header>
                    <div className="transaction-details-summary">
                        <p className="transaction-details-description">
                            <span className={`transaction-details-icon category-info ${
                                transactionDetails.type === "DEPOSIT" ? "food" : transactionDetails.category?.toLowerCase() || "other"
                            }`} aria-hidden="true">
                                <span className="category-icon">
                                    {transactionDetails.type === "DEPOSIT" ? <FaWallet /> : getCategoryIcon(transactionDetails.category)}
                                </span>
                            </span>
                            <span>{transactionDetails.description || `Transaction #${transactionDetails.id}`}</span>
                        </p>
                        <strong className={getAmountClass(transactionDetails.amount, transactionDetails.type)}>
                            {formatMoney(transactionDetails.amount, transactionDetails.currency)}
                        </strong>
                    </div>
                    <dl>
                        <dt><FaRegUser aria-hidden="true" />{" "}{t("Added by")}</dt><dd>{transactionDetails.createdByName || "Unknown"}</dd>
                        <dt><FaWallet className="transaction-details-wallet" aria-hidden="true" />{" "}{t("Paid by")}</dt><dd>{transactionDetails.paidByName || (transactionDetails.splitType === "SELF_PAID" ? t("Each participant")
                            : transactionDetails.splits?.some((split) => split.paidAmount != null) ? t("Multiple people") : "Unknown")}</dd>
                        <dt><FaCalendarAlt aria-hidden="true" />{" "}{t("Transaction date")}</dt>
                        <dd>{transactionDetails.transactionDate ? formatDate(transactionDetails.transactionDate) : "Unknown"}</dd>
                    </dl>
                    {transactionDetails.type === "EXPENSE" && (
                        <section className="transaction-split-details" aria-labelledby="transaction-split-title">
                            <h3 id="transaction-split-title"><FaUsers aria-hidden="true" />{" "}{t("Split details")}</h3>
                            <p className="transaction-split-method">
                                {transactionDetails.splitType === "NONE"
                                    ? t("Not split")
                                    : (transactionDetails.splitType === "SELF_PAID" ? t("Everyone paid their share") : t(splitMethods[transactionDetails.splitType] ?? "Split method unavailable")) ?? t("Split method unavailable")}
                            </p>
                            {["EQUAL", "EXACT", "SELF_PAID"].includes(transactionDetails.splitType) && (
                                transactionDetails.splits?.length ? (
                                    <ul className="transaction-split-shares" aria-label={t("Recorded shares")}>
                                        {transactionDetails.splits.map((split) => (
                                            <li key={split.userId}>
                                                <span>
                                                    {[split.firstName, split.lastName].filter(Boolean).join(" ") || split.email || "Unknown"}
                                                </span>
                                                <strong className={split.shareAmount != null ? "expense-color" : undefined}>
                                                    {split.shareAmount == null
                                                        ? t("Amount unavailable")
                                                        : formatMoney(split.shareAmount, transactionDetails.currency)}
                                                    {split.paidAmount != null && (
                                                        <small>{" "}{t("· Paid")}{" "}{formatMoney(split.paidAmount, transactionDetails.currency)}</small>
                                                    )}
                                                </strong>
                                            </li>
                                        ))}
                                    </ul>
                                ) : <p>{t("Individual shares are unavailable.")}</p>
                            )}
                            {transactionDetails.splitType === "NONE" && <p>{t("No split was recorded.")}</p>}
                            {transactionDetails.splitType === "TREAT" && (
                                <p className="transaction-treat-note"><FaGift aria-hidden="true" /> {treatedGroupText(transactionDetails)}</p>
                            )}
                        </section>
                    )}
                    <button type="button" onClick={() => setHistoryTarget({ id: transactionDetails.id })}>
                        <FaHistory className="transaction-history-inline-icon" aria-hidden="true" />{t("View history")}</button>
                </dialog>, document.body
            )}

            {historyTarget && <TransactionHistoryDialog key={`${journeyId}:${historyTarget.id ?? "all"}`}
                journeyId={journeyId} target={historyTarget}
                formatDate={formatDate} onClose={() => setHistoryTarget(null)} />}

            {editingTransactionId !== null && (
                <div
                    className="transaction-modal-backdrop"
                    role="presentation"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeEditModal();
                        }
                    }}
                >
                    <section
                        className="transaction-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="edit-transaction-title"
                    >
                        <div className="transaction-modal-header">
                            <div>
                                <p className="transaction-modal-eyebrow">{t("Transaction #")}{editingTransactionId}
                                </p>
                                <h2 id="edit-transaction-title">{t("Edit Transaction")}</h2>
                            </div>

                            <button
                                type="button"
                                className="transaction-modal-close"
                                disabled={request.pending !== null} onClick={closeEditModal}
                                aria-label={t("Close edit transaction")}
                            >
                                ×
                            </button>
                        </div>

                        <div className="transaction-modal-body">
                            <div className="edit-transaction-grid">
                                <div className="modal-form-row">
                                    <label htmlFor="edit-transaction-date">
                                        <TransactionFieldCaption icon={<FaCalendarAlt />} tone="field-blue">{t("Date")}</TransactionFieldCaption>
                                    </label>
                                    <input
                                        id="edit-transaction-date"
                                        type="datetime-local"
                                        value={editTransactionDate}
                                        onChange={(event) => setEditTransactionDate(event.target.value)}
                                    />
                                </div>

                                <div className="modal-form-row">
                                    <label htmlFor="edit-category">
                                        <TransactionFieldCaption icon={getCategoryIcon(editCategory)} tone={(editCategory || "OTHER").toLowerCase()}>{t("Category")}</TransactionFieldCaption>
                                    </label>
                                    <select
                                        id="edit-category"
                                        value={editCategory}
                                        onChange={(event) => setEditCategory(event.target.value)}
                                    >
                                        <option value="">{t("Select category")}</option>
                                        <option value="TRANSPORTATION">{t("Transportation")}</option>
                                        <option value="ACCOMMODATION">{t("Accommodation")}</option>
                                        <option value="FOOD">{t("Food & Drinks")}</option>
                                        <option value="ENTERTAINMENT">{t("Entertainment")}</option>
                                        <option value="SHOPPING">{t("Shopping")}</option>
                                        <option value="INSURANCE">{t("Insurance")}</option>
                                        <option value="OTHER">{t("Other")}</option>
                                    </select>
                                </div>

                                <div className="modal-form-row modal-form-row-full">
                                    <label htmlFor="edit-description">
                                        <TransactionFieldCaption icon={<FaRegStickyNote />} tone="field-slate">{t("Description")}</TransactionFieldCaption>
                                    </label>
                                    <input
                                        id="edit-description"
                                        type="text"
                                        value={editDescription}
                                        onChange={(event) => setEditDescription(event.target.value)}
                                    />
                                </div>

                                <div className="modal-form-row">
                                    <label htmlFor="edit-budget">
                                        <TransactionFieldCaption icon={<FaWallet />} tone="deposit-color">{t("Budget")}</TransactionFieldCaption>
                                    </label>
                                    <MoneyInput
                                        id="edit-budget"
                                        currency={editCurrency}
                                        min="0"
                                        value={editDepositAmount}
                                        onChange={(event) => {
                                            setEditDepositAmount(event.target.value);
                                            if (event.target.value !== "") {
                                                setEditExpenseAmount("");
                                            }
                                        }}
                                    />
                                </div>

                                <div className="modal-form-row">
                                    <label htmlFor="edit-expense">
                                        <TransactionFieldCaption icon={<FaWallet />} tone="expense-color">{t("Expense")}</TransactionFieldCaption>
                                    </label>
                                    <MoneyInput
                                        id="edit-expense"
                                        currency={editCurrency}
                                        min="0"
                                        value={editExpenseAmount}
                                        onChange={(event) => {
                                            setEditExpenseAmount(event.target.value);
                                            if (event.target.value !== "") {
                                                setEditDepositAmount("");
                                            }
                                        }}
                                    />
                                </div>

                                <div className="modal-form-row modal-form-row-full">
                                    <label htmlFor="edit-currency">{t("Currency")}</label>
                                    <select id="edit-currency" value={editCurrency} disabled>
                                        {Object.entries(countryCurrencies).map(([country, code]) => (
                                            <option key={country} value={code}>{code}</option>
                                        ))}
                                    </select>
                                </div>

                                {editExpenseAmount !== "" && participants.length > 0 && (
                                    <div className="edit-split-section modal-form-row-full">
                                        <ExpenseSharingFields
                                            prefix="edit"
                                            hostId={editTreatHostId}
                                            onHostChange={setEditTreatHostId}
                                            individualPayments={editPayments}
                                            onIndividualPaymentsChange={setEditPayments}
                                            splitType={editingSplitConfiguration.splitType}
                                            payerId={editingSplitConfiguration.paidByUserId}
                                            participants={participants}
                                            onModeChange={changeEditSharingMode}
                                            onPayerChange={(value) => setEditingSplitConfiguration((current) => ({
                                                ...current, paidByUserId: value === "" ? "" : Number(value),
                                            }))}
                                            onSplitChange={(value) => {
                                                if (value === "SELF_PAID") setEditPayments(null);
                                                setEditingSplitConfiguration((current) => ({ ...current, splitType: value }));
                                            }}
                                        />
                                        {["EQUAL", "EXACT", "SELF_PAID"].includes(editingSplitConfiguration.splitType) && (
                                            <div className="edit-split-content">
                                                {editPayments != null ? (
                                                    <IndividualPaymentFields payments={editPayments} onChange={setEditPayments}
                                                        people={participants.filter(({ userId }) => editingSplitConfiguration.splits.some((share) => share.userId === userId))}
                                                        currency={editCurrency} />
                                                ) : editingSplitConfiguration.splitType === "SELF_PAID" ? (
                                                    <p className="split-explanation">{t("Each selected person paid their share. No repayment is due.")}</p>
                                                ) : <div className="split-explanation">
                                                    <strong>
                                                        {participants.find(
                                                            (participant) =>
                                                                participant.userId === Number(editingSplitConfiguration.paidByUserId)
                                                        )
                                                            ? `${participants.find(
                                                                (participant) =>
                                                                    participant.userId === Number(editingSplitConfiguration.paidByUserId)
                                                            ).firstName} ${participants.find(
                                                                (participant) =>
                                                                    participant.userId === Number(editingSplitConfiguration.paidByUserId)
                                                            ).lastName}`.trim()
                                                            : t("The selected payer")}
                                                        { " " + t("paid {amount} upfront.", { amount: formatMoney(editExpenseAmount || 0, editCurrency) })}
                                                    </strong>
                                                    <span>
                                                        {editingSplitConfiguration.splitType !== "EXACT"
                                                            ? editingSplitConfiguration.splits.length > 0
                                                                ? t("{count} selected · approximately {amount} per person", { count: editingSplitConfiguration.splits.length, amount: formatMoney(Number(editExpenseAmount || 0) / editingSplitConfiguration.splits.length, editCurrency) })
                                                                : t("Select at least one person to calculate each share.")
                                                            : t("Enter the part of the total bill each person should be responsible for.")}
                                                    </span>
                                                </div>}

                                                <div className="edit-participants-header">
                                                    <div>
                                                        <h3>{t("Who should share this expense?")}</h3>
                                                        <p>
                                                            {editingSplitConfiguration.splitType !== "EXACT"
                                                                ? t("The total will be divided equally among the selected people.")
                                                                : t("Enter each selected person’s share of the total bill.")}
                                                        </p>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        className="edit-include-everyone"
                                                        onClick={selectAllEditParticipants}
                                                    >{t("Include everyone")}</button>
                                                </div>

                                                <div className="edit-participant-list">
                                                    {participants.map((participant) => {
                                                        const selectedSplit = editingSplitConfiguration.splits.find(
                                                            (split) => split.userId === participant.userId
                                                        );
                                                        const isSelected = Boolean(selectedSplit);

                                                        return (
                                                            <div
                                                                className={`edit-participant-row ${isSelected ? "selected" : ""}`}
                                                                key={participant.userId}
                                                            >
                                                                <label className="edit-participant-choice">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={isSelected}
                                                                        onChange={() => toggleEditParticipant(participant.userId)}
                                                                    />

                                                                    <span>
                                                                        <strong>
                                                                            {`${participant.firstName} ${participant.lastName}`.trim()}
                                                                        </strong>
                                                                        <small>{participant.email}</small>
                                                                    </span>
                                                                </label>

                                                                {editingSplitConfiguration.splitType === "EXACT"
                                                                    && isSelected && (
                                                                    <div className="edit-exact-amount">
                                                                        <span>{editCurrency}</span>
                                                                        <MoneyInput
                                                                            currency={editCurrency}
                                                                            min="0.01"
                                                                            value={selectedSplit.shareAmount ?? ""}
                                                                            onChange={(event) =>
                                                                                updateEditExactAmount(
                                                                                    participant.userId,
                                                                                    event.target.value
                                                                                )
                                                                            }
                                                                            aria-label={t("Amount for {name}", { name: participant.firstName })}
                                                                        />
                                                                    </div>
                                                                )}

                                                                {editingSplitConfiguration.splitType !== "EXACT"
                                                                    && isSelected && (
                                                                    <div className="equal-share-amount">
                                                                        <small>{t("Share")}</small>
                                                                        <strong>
                                                                            {formatMoney(equalShare(editExpenseAmount, editCurrency, editingSplitConfiguration.splits.length,
                                                                                editingSplitConfiguration.splits.findIndex(({ userId }) => userId === participant.userId)), editCurrency)}
                                                                        </strong>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>

                                                {editingSplitConfiguration.splitType === "EXACT" && (
                                                    <div className="edit-split-total">
                                                        <span>{t("Assigned")}</span>
                                                        <strong>
                                                            {formatMoney(editingSplitConfiguration.splits.reduce(
                                                                    (total, split) =>
                                                                        total + Number(split.shareAmount || 0),
                                                                    0
                                                                ), editCurrency)}
                                                            {" / "}
                                                            {formatMoney(editExpenseAmount || 0, editCurrency)}
                                                        </strong>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="transaction-modal-footer">
                            <button type="button" className="cancel-button" disabled={request.pending !== null} onClick={closeEditModal}>{t("Cancel")}</button>
                            <button
                                type="button"
                                className="save-button"
                                disabled={request.pending !== null} aria-busy={request.pending === "edit"} data-pending={request.pending === "edit"}
                                onClick={() => handleSaveTransaction(editingTransactionId)}
                            >{t("Save Changes")}</button>
                        </div>
                    </section>
                </div>
            )}
            
        </div>
        </AppLayout>
    );
}

export default TransactionPage;
