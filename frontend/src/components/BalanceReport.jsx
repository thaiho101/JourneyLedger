import { getLocale, t } from "../i18n/language";
import { createPortal } from "react-dom";
import { FiArrowDown, FiX } from "react-icons/fi";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState } from "react";

function PdfIcon({ download = false }) {
    return (
        <span className="balance-pdf-icon" aria-hidden="true">
            <span className="balance-pdf-paper" />
            <span className="balance-pdf-badge">PDF</span>
            {download && <FiArrowDown className="balance-pdf-arrow" />}
        </span>
    );
}

function ReportPages({ document }) {
    const canvas = useRef(null);
    const [pageNumber, setPageNumber] = useState(1);
    const [renderError, setRenderError] = useState("");

    useEffect(() => {
        let isCurrent = true;
        let render;
        document.getPage(pageNumber).then((page) => {
            if (!isCurrent) return;
            const node = canvas.current;
            const viewport = page.getViewport({ scale: 1.65 });
            node.width = viewport.width;
            node.height = viewport.height;
            render = page.render({ canvasContext: node.getContext("2d"), viewport });
            return render.promise;
        }).catch(() => {
            if (isCurrent) setRenderError(t("Could not display this page."));
        });
        return () => {
            isCurrent = false;
            render?.cancel();
        };
    }, [document, pageNumber]);

    function showPage(page) {
        setRenderError("");
        setPageNumber(page);
    }

    return (
        <section className="balance-report-pages">
            <nav aria-label={t("PDF pages")}>
                <button type="button" onClick={() => showPage(pageNumber - 1)} disabled={pageNumber <= 1}>{t("Previous")}</button>
                <span aria-live="polite">{t("Page")}{" "}{pageNumber}{" "}{t("of")}{" "}{document.numPages}</span>
                <button type="button" onClick={() => showPage(pageNumber + 1)}
                    disabled={pageNumber >= document.numPages}>{t("Next")}</button>
            </nav>
            {renderError && <p role="alert">{renderError}</p>}
            <canvas key={pageNumber} ref={canvas} aria-label={t("Report page {page}", { page: pageNumber })} />
        </section>
    );
}

export default function BalanceReport({ journeyName, title, scope, headers, rows, headerTarget, sections = [] }) {
    const dialog = useRef(null);
    const objectUrl = useRef(null);
    const loadingTask = useRef(null);
    const attempt = useRef(0);
    const [preview, setPreview] = useState(null);
    const [pending, setPending] = useState(false);
    const generating = useRef(false);
    const [error, setError] = useState("");

    useEffect(() => () => {
        attempt.current += 1;
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        void loadingTask.current?.destroy().catch(() => {});
    }, []);

    async function showPreview() {
        if (generating.current) return;
        generating.current = true;
        const request = ++attempt.current;
        setError("");
        setPending(true);
        try {
            const [{ default: pdfMake }, { default: fonts }, pdfjs] = await Promise.all([
                import("pdfmake/build/pdfmake.js"), import("pdfmake/build/vfs_fonts.js"), import("pdfjs-dist"),
            ]);
            pdfMake.addVirtualFileSystem(fonts);
            const theme = getComputedStyle(window.document.documentElement);
            const pdfRows = (data) => data.map((row) => row.map((cell) =>
                typeof cell === "object" && cell?.moneyTone
                    ? { text: cell.text, color: theme.getPropertyValue(`--money-${cell.moneyTone}`).trim(), bold: true }
                    : cell ?? ""
            ));
            const reportTable = (columns, data) => ({
                layout: "lightHorizontalLines",
                table: {
                    headerRows: 1,
                    widths: columns.map(() => "*"),
                    body: [columns.map((text) => ({ text, bold: true, fillColor: "#eef3f7" })), ...pdfRows(data)],
                },
            });
            const document = pdfMake.createPdf({
                pageOrientation: headers.length > 4 ? "landscape" : "portrait",
                defaultStyle: { fontSize: 10, color: "#172b42" },
                content: [
                    { text: journeyName, fontSize: 12, margin: [0, 0, 0, 6] },
                    { text: title, fontSize: 20, bold: true, margin: [0, 0, 0, 12] },
                    ...(scope ? [{ text: scope, margin: [0, 0, 0, 6] }] : []),
                    { text: new Date().toLocaleString(getLocale()), margin: [0, 0, 0, 12] },
                    ...(rows.length ? [reportTable(headers, rows)] : []),
                    ...sections.flatMap((section) => [
                        { text: section.title, fontSize: 15, bold: true, margin: [0, 14, 0, 6] },
                        reportTable(section.headers, section.rows),
                    ]),
                ],
                footer: (page, total) => ({ text: `${page} / ${total}`, alignment: "center", fontSize: 9 }),
            });
            const blob = await new Promise((resolve, reject) => document.getBlob((value) => {
                if (value) resolve(value);
                else reject(new Error(t("PDF generation failed")));
            }));
            if (attempt.current !== request) return;
            pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
            const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
            if (attempt.current !== request) {
                await task.destroy();
                return;
            }
            loadingTask.current = task;
            const pages = await task.promise;
            if (attempt.current !== request) return;
            objectUrl.current = URL.createObjectURL(blob);
            setPreview({ url: objectUrl.current, pages });
            dialog.current.showModal();
        } catch {
            if (attempt.current === request) {
                clearPreview();
                setError(t("Could not prepare the PDF."));
            }
        } finally {
            generating.current = false;
            if (attempt.current === request) setPending(false);
        }
    }

    function clearPreview() {
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = null;
        void loadingTask.current?.destroy().catch(() => {});
        loadingTask.current = null;
        setPreview(null);
    }

    return headerTarget && createPortal(
        <div className="balance-report">
            <button type="button" className="balance-pdf-action" onClick={showPreview} aria-busy={pending} data-pending={pending} disabled={pending || (rows.length === 0 && sections.length === 0)}>
                <PdfIcon />
                {pending ? t("Preparing PDF…") : t("Export PDF")}
            </button>
            {error && <p role="alert">{error}</p>}
            <dialog ref={dialog} className="balance-report-dialog" onClose={clearPreview}
                aria-label={`${title} · ${t("PDF preview")}`}>
                <header>
                    <h3>{t("PDF preview")}</h3>
                    <div className="balance-header-actions">
                        {preview && (
                            <a className="balance-pdf-action" href={preview.url} download="JourneyLedger-report.pdf">
                                <PdfIcon download /> {t("Download PDF")}
                            </a>
                        )}
                        <button type="button" className="transaction-modal-close" aria-label={t("Close")}
                            onClick={() => dialog.current.close()}>
                            <FiX aria-hidden="true" />
                        </button>
                    </div>
                </header>
                {preview && <ReportPages document={preview.pages} />}
            </dialog>
        </div>,
        headerTarget
    );
}
