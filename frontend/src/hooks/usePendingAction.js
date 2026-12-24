import { useRef, useState } from "react";

export default function usePendingAction() {
    const action = useRef(null);
    const [pending, setPending] = useState(null);

    function start(key = "submit") {
        if (action.current !== null) return false;
        action.current = key;
        setPending(key);
        return true;
    }

    function finish() {
        action.current = null;
        setPending(null);
    }

    return { action, pending, start, finish };
}
