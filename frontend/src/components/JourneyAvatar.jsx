import { useEffect, useState } from "react";
import { getParticipantAvatar } from "../services/userService";
import AccountAvatar from "./AccountAvatar";

export default function JourneyAvatar({ journeyId, userId, name, className }) {
    const [photo, setPhoto] = useState(null);

    useEffect(() => {
        if (journeyId == null || userId == null) return;
        let cancelled = false;
        let source;
        getParticipantAvatar(journeyId, userId).then((image) => {
            if (cancelled || !image) return;
            source = URL.createObjectURL(image);
            setPhoto({ journeyId, userId, source });
        }).catch(() => {});
        return () => {
            cancelled = true;
            if (source) URL.revokeObjectURL(source);
        };
    }, [journeyId, userId]);

    const source = photo?.journeyId === journeyId && photo?.userId === userId ? photo?.source : null;
    return <AccountAvatar name={name} source={source} className={className} />;
}
