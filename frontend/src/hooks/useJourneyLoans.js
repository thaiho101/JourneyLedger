import { useEffect, useState } from "react";
import { loanRequest } from "../services/loanService";

export function useJourneyLoans(journeyId) {
    const [state, setState] = useState(null);
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        loanRequest(journeyId, "", undefined, controller.signal).then((book) => {
            setState({ journeyId, revision, book });
        }).catch((error) => {
            if (!controller.signal.aborted) setState({ journeyId, revision, error: error.message });
        });
        return () => controller.abort();
    }, [journeyId, revision]);
    const current = state?.journeyId === journeyId && state.revision === revision ? state : null;
    return { book: current?.book, error: current?.error, refresh: () => setRevision((value) => value + 1) };
}

