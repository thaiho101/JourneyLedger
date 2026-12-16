export default function BalanceAvatar({ name, tone, compact = false }) {
    const toneClass = tone === "out" ? "debtor-avatar" : tone === "in" ? "recipient-avatar" : "neutral-balance-avatar";
    const [initial] = name?.trim() || "?";

    return (
        <span className={`debt-avatar ${toneClass}${compact ? " debt-avatar-compact" : ""}`} aria-hidden="true">
            {initial.toUpperCase()}
        </span>
    );
}
