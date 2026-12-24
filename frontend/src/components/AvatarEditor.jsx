import usePendingAction from "../hooks/usePendingAction";
import { useContext, useEffect, useRef, useState } from "react";
import { AvatarContext } from "./avatarContext";
import AccountAvatar from "./AccountAvatar";
import { saveAvatar } from "../services/userService";
import { t } from "../i18n/language";

const SIZE = 256;

export default function AvatarEditor({ name }) {
    const request = usePendingAction();
    const { source, reload } = useContext(AvatarContext);
    const canvas = useRef(null);
    const thumbnail = useRef(null);
    const selection = useRef(0);
    const [image, setImage] = useState(null);
    const [zoom, setZoom] = useState(1);
    const [x, setX] = useState(50);
    const [y, setY] = useState(50);
    const busy = request.pending !== null;
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    useEffect(() => () => { selection.current += 1; }, []);
    useEffect(() => () => image?.close(), [image]);

    useEffect(() => {
        if (!image) return;
        const size = Math.min(image.width, image.height) / zoom;
        const left = (image.width - size) * x / 100;
        const top = (image.height - size) * y / 100;
        for (const preview of [canvas.current, thumbnail.current]) {
            const context = preview.getContext("2d");
            context.clearRect(0, 0, SIZE, SIZE);
            context.drawImage(image, left, top, size, size, 0, 0, SIZE, SIZE);
        }
    }, [image, zoom, x, y]);

    async function pickImage(event) {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;
        const request = ++selection.current;
        setMessage("");
        setError("");
        setImage(null);
        if (file.size > 10 * 1024 * 1024) {
            setError(t("Choose an image under 10 MB."));
            return;
        }
        try {
            const bitmap = await createImageBitmap(file);
            if (request !== selection.current) {
                bitmap.close();
                return;
            }
            setZoom(1);
            setX(50);
            setY(50);
            setImage(bitmap);
        } catch {
            if (request === selection.current) setError(t("This image could not be opened."));
        }
    }

    async function submit() {
        setError("");
        if (!request.start()) return;
        try {
            const image = await new Promise((resolve) => canvas.current.toBlob(resolve, "image/png"));
            if (!image) throw new Error("Image encoding failed");
            await saveAvatar(image);
            reload();
            setImage(null);
            setMessage(t("Profile photo updated."));
        } catch {
            setError(t("The profile photo could not be saved. Try again."));
        } finally {
            request.finish();
        }
    }

    return (
        <section className="account-avatar-editor" aria-label={t("Profile photo")}>
            <div className="account-avatar-controls">
                <div className="account-avatar-large"><AccountAvatar name={name} source={source} /></div>
                <label className="account-avatar-picker">
                    {t("Change profile photo")}
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickImage} disabled={busy} />
                </label>
            </div>
            {image && (
                <div className="account-avatar-crop">
                    <div className="account-avatar-previews">
                        <canvas ref={canvas} width={SIZE} height={SIZE} aria-label={t("Profile photo preview")} />
                        <canvas ref={thumbnail} width={SIZE} height={SIZE} aria-label={t("Sidebar preview")} />
                    </div>
                    <label>{t("Zoom")}<input type="range" min="1" max="3" step="0.05" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} disabled={busy} /></label>
                    <label>{t("Horizontal position")}<input type="range" value={x} onChange={(event) => setX(Number(event.target.value))} disabled={busy} /></label>
                    <label>{t("Vertical position")}<input type="range" value={y} onChange={(event) => setY(Number(event.target.value))} disabled={busy} /></label>
                    <div className="account-avatar-actions">
                        <button type="button" onClick={() => setImage(null)} disabled={busy}>{t("Cancel")}</button>
                        <button type="button" className="btn-primary" onClick={submit} disabled={busy} aria-busy={busy} data-pending={busy}>{t(busy ? "Saving…" : "Save photo")}</button>
                    </div>
                </div>
            )}
            {message && <p role="status">{message}</p>}
            {error && <p role="alert">{error}</p>}
        </section>
    );
}
