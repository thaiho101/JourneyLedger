export default function AccountAvatar({ name, source, className = "account-avatar" }) {
    const initial = Array.from((name ?? "").trim())[0]?.toLocaleUpperCase() || "?";
    return (
        <span className={className} aria-hidden="true">
            {source ? <img className="user-avatar-photo" src={source} alt="" /> : initial}
        </span>
    );
}
