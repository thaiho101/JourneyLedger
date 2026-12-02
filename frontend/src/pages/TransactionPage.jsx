import { useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { createTransaction, deleteTransaction, getCategorySummary, getTransactions, updateTransaction } from "../services/transactionService";
import { useNavigate } from "react-router-dom";
import { getJourneyById } from "../services/journeyService";
import { getJourneyParticipants } from "../services/journeyShareService";
import "../styles/TransactionPage.css";
import "../styles/Common.css";
import AppLayout from "../components/AppLayout";
import { FaTrash } from "react-icons/fa";

import {
    FaCar,
    FaHotel,
    FaUtensils,
    FaGamepad,
    FaShoppingBag,
    FaShieldAlt,
    FaEllipsisH,
    FaCalendarAlt
} from "react-icons/fa";
import { MdArrowBackIosNew } from "react-icons/md";



function TransactionPage() {
    const [transactions, setTransactions] = useState([]);
    const { journeyId } = useParams();
    const [journeyName, setJourneyName] = useState("");
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    
    
    const navigate = useNavigate();

    const [currency, setCurrency] = useState("");
    const [transactionDate, setTransactionDate] = useState("");

    const [category, setCategory] = useState("");
    const [description, setDescription] = useState("...");
    const [depositAmount, setDepositAmount] = useState("");
    const [expenseAmount, setExpenseAmount] = useState("");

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

        async function loadTransactions() {
            try {

                const journey = await getJourneyById(journeyId);
                setJourneyName(journey.journeyName);
                setFromDate(journey.fromDate);
                setToDate(journey.toDate);
                setCurrency(journey.defaultCurrency);

                const transactionData = await getTransactions(journeyId);
                transactionData.sort((a, b) => new Date(b.transactionDate) - new Date(a.transactionDate));

                setTransactions(transactionData);

                const summaryData = await getCategorySummary(journeyId);
                setCategorySummary(summaryData);

                const participantData = await getJourneyParticipants(journeyId);
                setParticipants(participantData);

            } catch (error) {
                localStorage.removeItem("authToken");
                navigate("/login");
            }
        }

        loadTransactions();

    }, [journeyId, navigate]);

    useEffect(() => {
        if (editingTransactionId === null) {
            return;
        }

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        function handleKeyDown(event) {
            if (event.key === "Escape") {
                setEditingTransactionId(null);
            }
        }

        window.addEventListener("keydown", handleKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [editingTransactionId]);

    async function refreshCategorySummary() {
        const summaryData = await getCategorySummary(journeyId);
        setCategorySummary(summaryData);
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
        setSelectedParticipantIds([]);
        setExactSplitAmounts({});
    }

    async function handleCreateTransaction(event) {
        event.preventDefault();

        const hasBudget = depositAmount !== "";
        const hasExpense = expenseAmount !== "";

        if (hasBudget && hasExpense) {
            alert("❗ Please enter either Budget or Expense, not both.");
            return;
        }

        if (!hasBudget && !hasExpense) {
            alert("❗ Please enter a Budget or Expense amount.");
            return;
        }

        let amount;
        let type;

        if (depositAmount !== "") {
            amount = depositAmount;
            type = 'DEPOSIT';
        } else if (expenseAmount !== "") {
            amount = expenseAmount;
            type = 'EXPENSE';
        }

        if (type === "EXPENSE" && shouldSplit) {
        if (paidByUserId === "") {
            alert("❗ Please select who paid for this expense.");
            return;
        }

        if (selectedParticipantIds.length === 0) {
            alert("❗ Please select at least one participant.");
            return;
        }

        if (splitType === "EXACT") {
            const expenseCents = Math.round(
                Number(amount) * 100
            );

            const splitCents = selectedParticipantIds.reduce(
                (total, userId) => {
                    const shareAmount = Number(
                        exactSplitAmounts[userId] || 0
                    );

                    return total + Math.round(shareAmount * 100);
                },
                0
            );

            if (splitCents !== expenseCents) {
                alert(
                    "❗ Custom amounts must add up to the expense amount."
                );
                return;
            }
        }
    }

    const splits =
        type === "EXPENSE" && shouldSplit
            ? selectedParticipantIds.map((userId) => ({
                userId,
                shareAmount:
                    splitType === "EXACT"
                        ? Number(exactSplitAmounts[userId])
                        : null,
            }))
            : [];

        const transactionRequest = {
            amount: Number(amount),
            description,
            currency,
            type,
            transactionDate,
            category,

            paidByUserId:
                type === "EXPENSE" && shouldSplit
                    ? Number(paidByUserId)
                    : null,

            splitType:
                type === "EXPENSE" && shouldSplit
                    ? splitType
                    : "NONE",

            splits,
        };

        const newTransaction = await createTransaction(
            journeyId,
            transactionRequest
        );

        if (!newTransaction) {
            return;
        }

        // setTransactions([newTransaction, ...transactions]);

        const updatedTransaction = [newTransaction, ...transactions].sort((a, b) => new Date(b.transactionDate) - new Date(a.transactionDate));
        setTransactions(updatedTransaction);

        await refreshCategorySummary();

        setDescription("");
        setDepositAmount("");
        setExpenseAmount("");
        setTransactionDate("");

        setShouldSplit(false);
        setPaidByUserId("");
        clearSplitConfiguration();
    }

    async function handleDeleteTransaction(transactionId) {
        const confirmed = confirm("🗑️ Are you sure you want to delete this transaction?");
        if (!confirmed) {
            return
        }

        try {
            await deleteTransaction(journeyId, transactionId);
            setTransactions(transactions.filter(transaction => transaction.id !== transactionId));

            await refreshCategorySummary();

            alert("✅ Transaction deleted successfully!");
        } catch (error) {
            alert("❌ Delete failed! Please try again.");
        }


    }

    function closeEditModal() {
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
        setEditingSplitConfiguration({
            paidByUserId: transaction.paidByUserId || transaction.createdByUserId || "",
            splitType: transaction.splitType || "NONE",
            splits: (transaction.splits || []).map((split) => ({
                userId: split.userId,
                shareAmount: split.shareAmount,
            })),
        });
    }

    function handleEditSplitToggle(checked) {
        setEditingSplitConfiguration((current) => {
            if (!checked) {
                return {
                    paidByUserId: "",
                    splitType: "NONE",
                    splits: [],
                };
            }

            return {
                paidByUserId: current.paidByUserId || "",
                splitType: current.splitType === "NONE" ? "EQUAL" : current.splitType,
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
        const confirmed = confirm("Save changes to this transaction?");

        if (!confirmed) {
            return;
        }

        const hasBudget = editDepositAmount !== "";
        const hasExpense = editExpenseAmount !== "";

        if (hasBudget && hasExpense) {
            alert("❗ Please enter either Budget or Expense, not both.");
            return;
        }

        if (!hasBudget && !hasExpense) {
            alert("❗ Please enter a Budget or Expense amount.");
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
            alert("Please type a positive number");
            return;
        }

        const hasSplit =
            type === "EXPENSE"
            && editingSplitConfiguration.splitType !== "NONE";

        if (hasSplit && editingSplitConfiguration.paidByUserId === "") {
            alert("❗ Please select who paid for this expense.");
            return;
        }

        if (hasSplit && editingSplitConfiguration.splits.length === 0) {
            alert("❗ Please select at least one participant.");
            return;
        }

        if (hasSplit && editingSplitConfiguration.splitType === "EXACT") {
            const hasInvalidShare = editingSplitConfiguration.splits.some(
                (split) => Number(split.shareAmount) <= 0
            );

            if (hasInvalidShare) {
                alert("❗ Every custom amount must be greater than zero.");
                return;
            }

            const expenseCents = Math.round(Number(amount) * 100);
            const splitCents = editingSplitConfiguration.splits.reduce(
                (total, split) => total + Math.round(Number(split.shareAmount) * 100),
                0
            );

            if (splitCents !== expenseCents) {
                alert("❗ Custom amounts must add up to the expense amount.");
                return;
            }
        }

        try {
            const normalizedSplits = hasSplit
                ? editingSplitConfiguration.splits.map((split) => ({
                    userId: split.userId,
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
                hasSplit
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

            await refreshCategorySummary();

            closeEditModal();
            setCategory("");
            alert("✅ Changes saved successfully!")
        } catch (error) {
            console.error("Save transaction failed:", error);
            alert(`❗ ${error.message || "Save transaction failed"}`);
        }
    }

    const totalDeposit = transactions.filter(t => t.type === "DEPOSIT").reduce((sum, t) => sum + Number(t.amount), 0);
    const totalExpense = transactions.filter(t => t.type === "EXPENSE").reduce((sum, t) => sum + Number(t.amount), 0);
    const balance = totalDeposit - totalExpense;

    function formatDate(dateString) {
        return new Date(dateString).toLocaleString();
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

    function DisplayDate(date) {
        if (!date) return "";
        const dateString = date;

        // Split by parts so it parses exactly as written (Year-Month-Day)
        const [year, month, day] = dateString.split("-");
        const dateObj = new Date(year, month - 1, day);

        // Format options: June 20, 2026
        const options = {
            year: "numeric",
            month: "long",
            day: "numeric",
            timeZone: "UTC", // Prevents timezone shifts
        };

        return new Intl.DateTimeFormat("en-US", options).format(dateObj);
    }


    return (
        <AppLayout title={
            <span className="journey-header-title">
                <button className="back-to-journeys-btn" onClick={() => navigate(-1)}><MdArrowBackIosNew /></button>
                <span className="journey-name">{journeyName}</span>
                <span className="journey-duration">
                    <FaCalendarAlt className="journey-calendar-icon" />
                    {DisplayDate(fromDate)} - {DisplayDate(toDate)}
                </span>
            </span>
        }>
        <div className="page-container">

            <div className="summary-card">
                <h2 className="summary-title">Summary</h2>
                <div className="summary-content">
                    <div className="summary-item">
                        <div className="summary-label">Journey Budget</div>
                        <div className="summary-value totalDeposit">
                            {totalDeposit.toLocaleString("en-US", { minimumFractionDigits: 2})} {currency}
                        </div>
                    </div>

                    <div className="summary-item">
                        <div className="summary-label">Total Expenses</div>
                        <div className="summary-value totalExpense">
                            {totalExpense.toLocaleString("en-US", {
                                minimumFractionDigits: 2
                            })} {currency}
                        </div>
                    </div>
                    
                    <div className="summary-item">
                        <div className="summary-label">Remaining Balance</div>
                        <div className="summary-value">
                            {balance.toLocaleString("en-US", {
                                minimumFractionDigits: 2
                            })} {currency}
                        </div>
                    </div>
                </div>
                
            </div>

            <div className="category-summary-card">
                <h4>Category Breakdown ({currency})</h4>
                {completedCategorySummary.map((item) => (
                    <div key={item.category} className={`category-summary-row ${item.category.toLowerCase()}`}>
                        <div className={`category-info ${item.category.toLowerCase()}`}>
                            <span className="category-icon">
                                {getCategoryIcon(item.category)}
                            </span>
                            <span className="category-name">{item.category.charAt(0).toUpperCase() + item.category.slice(1).toLowerCase()}</span>
                        </div>

                        <div className="category-amount-percentage">

                            <span className="category-amount">
                                {Number(item.totalExpense).toLocaleString("en-US", {
                                    minimumFractionDigits: 2
                                })}
                            </span>

                            <span className="category-percentage">
                                {item.percentage}%
                            </span>

                        </div>

                    </div>
                ))}
            </div>

            <div className="form-card">
                <h2 className="section-title">Add New Transaction</h2>

                <form onSubmit={handleCreateTransaction} className="transaction-form">
                    <div className="form-row currency-select">
                        <label >Currency</label>
                        <select value={currency} disabled>
                            {
                                Object.entries(countryCurrencies).map(([country, code]) => (
                                    <option key={code} value={code}>
                                        {code}
                                    </option>
                                ))
                            }
                        </select>
                    </div>

                    <div className="form-row">
                        <label >Date</label>
                        <input value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} type="datetime-local" required/>
                    </div>

                    <div className="form-row">
                        <label >Category</label>
                        <select value={category} onChange={(e) => setCategory(e.target.value)} required>
                            <option value="">Select category</option>
                            <option value="TRANSPORTATION">Transportation</option>
                            <option value="ACCOMMODATION">Accommodation</option>
                            <option value="FOOD">Food</option>
                            <option value="ENTERTAINMENT">Entertainment</option>
                            <option value="SHOPPING">Shopping</option>
                            <option value="INSURANCE">Insurance</option>
                            <option value="OTHER">Other</option>
                        </select>
                    </div>

                    <div className="form-row">
                        <label >Description</label>
                        <input value={description} onChange={(e) => setDescription(e.target.value)} type="text"/>
                    </div>

                    <div className="form-row">
                        <label >Budget</label>
                        <input value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} type="number" min="0" step={0.01}/>
                    </div>

                    <div className="form-row">
                        <label >Expense</label>
                        <input value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} type="number" min="0" step={0.01}/>
                    </div>

                    {expenseAmount !== "" && participants.length > 1 && (
    <div className="split-section">
        <label className="split-toggle">
            <input
                type="checkbox"
                checked={shouldSplit}
                onChange={(event) => {
                    const checked = event.target.checked;

                    setShouldSplit(checked);

                    if (checked) {
                        setSplitType("EQUAL");
                        selectAllParticipants();
                    } else {
                        setPaidByUserId("");
                        clearSplitConfiguration();
                    }
                }}
            />

            <span>Split this expense with trip members</span>
        </label>

        {shouldSplit && (
    <>
        <div className="split-controls">
            <div className="form-row">
                <label>Paid by</label>

                <select
                    value={paidByUserId}
                    onChange={(event) =>
                        setPaidByUserId(event.target.value)
                    }
                >
                    <option value="">Select payer</option>

                    {participants.map((participant) => (
                        <option
                            key={participant.userId}
                            value={participant.userId}
                        >
                            {participant.firstName}{" "}
                            {participant.lastName}
                        </option>
                    ))}
                </select>
            </div>

            <div className="form-row">
                <label>Split method</label>

                <select
                    value={splitType}
                    onChange={(event) => {
                        setSplitType(event.target.value);
                        setExactSplitAmounts({});
                    }}
                >
                    <option value="EQUAL">
                        Split equally
                    </option>

                    <option value="EXACT">
                        Custom amounts
                    </option>
                </select>
            </div>
        </div>

        <div className="split-participants">
            <div className="split-participants-header">
                <strong>Who shares this expense?</strong>

                <button
                    type="button"
                    className="btn-secondary"
                    onClick={selectAllParticipants}
                >
                    Include everyone
                </button>
            </div>

            {participants.map((participant) => {
                const selected =
                    selectedParticipantIds.includes(
                        participant.userId
                    );

                return (
                    <div
                        key={participant.userId}
                        className="split-participant-row"
                    >
                        <label>
                            <input
                                type="checkbox"
                                checked={selected}
                                onChange={() =>
                                    toggleParticipant(
                                        participant.userId
                                    )
                                }
                            />

                            <span>
                                {participant.firstName}{" "}
                                {participant.lastName}
                            </span>
                        </label>

                        {splitType === "EXACT" && selected && (
                            <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                placeholder="Amount"
                                value={
                                    exactSplitAmounts[
                                        participant.userId
                                    ] || ""
                                }
                                onChange={(event) =>
                                    setExactSplitAmounts(
                                        (currentAmounts) => ({
                                            ...currentAmounts,
                                            [participant.userId]:
                                                event.target.value,
                                        })
                                    )
                                }
                            />
                        )}
                    </div>
                );
            })}
        </div>
    </>
)}
    </div>
)}

                    <button className="btn-primary" type='submit'>Add Transaction</button>
                </form>
            </div>

            <div className="table-card">
                <table className="transaction-table">
                    <thead>
                        <tr>
                            <th className="fixed-col-date">Date</th>
                            <th>Category</th>
                            <th>Description</th>
                            <th>Budget</th>
                            <th>Expense</th>
                            <th className="hide-on-mobile">Currency</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {transactions.map((transaction) => (
                            <tr key={transaction.id}>
                                <td className="fixed-col-date">{formatDate(transaction.transactionDate)}</td>
                                <td>{transaction.category.charAt(0).toUpperCase() + transaction.category.slice(1).toLowerCase()}</td>
                                <td>{transaction.description}</td>
                                <td className={getAmountClass(transaction.amount, transaction.type === "DEPOSIT" ? "DEPOSIT" : null)}>
                                    {transaction.type === "DEPOSIT"
                                        ? Number(transaction.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })
                                        : (0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                                </td>
                                <td className={getAmountClass(transaction.amount, transaction.type === "EXPENSE" ? "EXPENSE" : null)}>
                                    {transaction.type === "EXPENSE"
                                        ? Number(transaction.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })
                                        : (0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                                </td>
                                <td className="hide-on-mobile">{transaction.currency}</td>
                                <td className="action-buttons">
                                    <button type="button" className="btn-primary" onClick={() => handleEditTransaction(transaction)}>
                                        Edit
                                    </button>
                                    <button
                                        type="button"
                                        className="btn-danger"
                                        onClick={() => handleDeleteTransaction(transaction.id)}
                                        aria-label="Delete transaction"
                                    >
                                        <FaTrash />
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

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
                                <p className="transaction-modal-eyebrow">
                                    Transaction #{editingTransactionId}
                                </p>
                                <h2 id="edit-transaction-title">Edit Transaction</h2>
                            </div>

                            <button
                                type="button"
                                className="transaction-modal-close"
                                onClick={closeEditModal}
                                aria-label="Close edit transaction"
                            >
                                ×
                            </button>
                        </div>

                        <div className="transaction-modal-body">
                            <div className="edit-transaction-grid">
                                <div className="modal-form-row">
                                    <label htmlFor="edit-transaction-date">Date</label>
                                    <input
                                        id="edit-transaction-date"
                                        type="datetime-local"
                                        value={editTransactionDate}
                                        onChange={(event) => setEditTransactionDate(event.target.value)}
                                    />
                                </div>

                                <div className="modal-form-row">
                                    <label htmlFor="edit-category">Category</label>
                                    <select
                                        id="edit-category"
                                        value={editCategory}
                                        onChange={(event) => setEditCategory(event.target.value)}
                                    >
                                        <option value="">Select category</option>
                                        <option value="TRANSPORTATION">Transportation</option>
                                        <option value="ACCOMMODATION">Accommodation</option>
                                        <option value="FOOD">Food</option>
                                        <option value="ENTERTAINMENT">Entertainment</option>
                                        <option value="SHOPPING">Shopping</option>
                                        <option value="INSURANCE">Insurance</option>
                                        <option value="OTHER">Other</option>
                                    </select>
                                </div>

                                <div className="modal-form-row modal-form-row-full">
                                    <label htmlFor="edit-description">Description</label>
                                    <input
                                        id="edit-description"
                                        type="text"
                                        value={editDescription}
                                        onChange={(event) => setEditDescription(event.target.value)}
                                    />
                                </div>

                                <div className="modal-form-row">
                                    <label htmlFor="edit-budget">Budget</label>
                                    <input
                                        id="edit-budget"
                                        type="number"
                                        min="0"
                                        step="0.01"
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
                                    <label htmlFor="edit-expense">Expense</label>
                                    <input
                                        id="edit-expense"
                                        type="number"
                                        min="0"
                                        step="0.01"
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
                                    <label htmlFor="edit-currency">Currency</label>
                                    <select id="edit-currency" value={editCurrency} disabled>
                                        {Object.entries(countryCurrencies).map(([country, code]) => (
                                            <option key={country} value={code}>{code}</option>
                                        ))}
                                    </select>
                                </div>

                                {editExpenseAmount !== "" && participants.length > 0 && (
                                    <div className="edit-split-section modal-form-row-full">
                                        <label className="split-toggle edit-split-toggle">
                                            <input
                                                type="checkbox"
                                                checked={editingSplitConfiguration.splitType !== "NONE"}
                                                onChange={(event) => handleEditSplitToggle(event.target.checked)}
                                            />
                                            <span>Split this expense with trip members</span>
                                        </label>

                                        {editingSplitConfiguration.splitType !== "NONE" && (
                                            <div className="edit-split-content">
                                                <div className="edit-split-settings">
                                                    <div className="modal-form-row">
                                                        <label htmlFor="edit-paid-by">Paid by</label>
                                                        <select
                                                            id="edit-paid-by"
                                                            value={editingSplitConfiguration.paidByUserId}
                                                            onChange={(event) =>
                                                                setEditingSplitConfiguration((current) => ({
                                                                    ...current,
                                                                    paidByUserId: event.target.value === ""
                                                                        ? ""
                                                                        : Number(event.target.value),
                                                                }))
                                                            }
                                                        >
                                                            <option value="">Select payer</option>
                                                            {participants.map((participant) => (
                                                                <option
                                                                    key={participant.userId}
                                                                    value={participant.userId}
                                                                >
                                                                    {`${participant.firstName} ${participant.lastName}`.trim()}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    </div>

                                                    <div className="modal-form-row">
                                                        <label htmlFor="edit-split-method">Split method</label>
                                                        <select
                                                            id="edit-split-method"
                                                            value={editingSplitConfiguration.splitType}
                                                            onChange={(event) =>
                                                                setEditingSplitConfiguration((current) => ({
                                                                    ...current,
                                                                    splitType: event.target.value,
                                                                }))
                                                            }
                                                        >
                                                            <option value="EQUAL">Split equally</option>
                                                            <option value="EXACT">Custom amounts</option>
                                                        </select>
                                                    </div>
                                                </div>

                                                <div className="edit-participants-header">
                                                    <div>
                                                        <h3>Who shares this expense?</h3>
                                                        <p>Select only the people involved in this transaction.</p>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        className="edit-include-everyone"
                                                        onClick={selectAllEditParticipants}
                                                    >
                                                        Include everyone
                                                    </button>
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
                                                                        <input
                                                                            type="number"
                                                                            min="0.01"
                                                                            step="0.01"
                                                                            placeholder="0.00"
                                                                            value={selectedSplit.shareAmount ?? ""}
                                                                            onChange={(event) =>
                                                                                updateEditExactAmount(
                                                                                    participant.userId,
                                                                                    event.target.value
                                                                                )
                                                                            }
                                                                            aria-label={`Amount for ${participant.firstName}`}
                                                                        />
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>

                                                {editingSplitConfiguration.splitType === "EXACT" && (
                                                    <div className="edit-split-total">
                                                        <span>Assigned</span>
                                                        <strong>
                                                            {editingSplitConfiguration.splits
                                                                .reduce(
                                                                    (total, split) =>
                                                                        total + Number(split.shareAmount || 0),
                                                                    0
                                                                )
                                                                .toFixed(2)} {editCurrency}
                                                            {" / "}
                                                            {Number(editExpenseAmount || 0).toFixed(2)} {editCurrency}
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
                            <button type="button" className="cancel-button" onClick={closeEditModal}>
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="save-button"
                                onClick={() => handleSaveTransaction(editingTransactionId)}
                            >
                                Save Changes
                            </button>
                        </div>
                    </section>
                </div>
            )}
            
        </div>
        </AppLayout>
    );
}

export default TransactionPage;
