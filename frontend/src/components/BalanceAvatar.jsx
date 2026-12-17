import JourneyAvatar from "./JourneyAvatar";

export default function BalanceAvatar({ journeyId, userId, name, tone, compact = false }) {
    const toneClass = tone === "out" ? "debtor-avatar" : tone === "in" ? "recipient-avatar" : "neutral-balance-avatar";
    return <JourneyAvatar journeyId={journeyId} userId={userId} name={name}
        className={`debt-avatar ${toneClass}${compact ? " debt-avatar-compact" : ""}`} />;
}
