import { useState } from "react";

export default function AccountAvatar({ name, source, className = "account-avatar" }) {
    const [failedSource, setFailedSource] = useState(null);
    const initial = Array.from((name ?? "").trim())[0]?.toLocaleUpperCase() || "?";
    return (
        <span className={className} aria-hidden="true">
            {source && source !== failedSource ? <img className="user-avatar-photo" src={source} alt="" onError={() => setFailedSource(source)} /> : initial}
        </span>
    );
}
