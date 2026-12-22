// Shared iOS-style building blocks, on top of Puppertino's classes.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Minus, Plus, X } from "@phosphor-icons/react";
import { usePhotoURL } from "../hooks";

/** Large-title navigation bar, like the top of an iPhone app screen. */
export function NavBar({ title, subtitle, leading, trailing }: { title: string; subtitle?: string; leading?: ReactNode; trailing?: ReactNode }) {
  return (
    <header className="p-nav-bar nav">
      {(leading || trailing) && (
        <div className="p-nav-bar__row">
          <div>{leading}</div>
          <div>{trailing}</div>
        </div>
      )}
      <h1 className="p-nav-bar__large">{title}</h1>
      {subtitle && <p className="nav-sub">{subtitle}</p>}
    </header>
  );
}

/** Grouped, inset list section with an optional header and footer. */
export function Section({ header, footer, children, className = "", id }: { header?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={`section ${className}`} id={id}>
      {header && <div className="p-list-touch-header">{header}</div>}
      <ul className="p-list p-list-touch p-list-inset">{children}</ul>
      {footer && <div className="p-list-touch-footer">{footer}</div>}
    </section>
  );
}

/** One list row. Becomes a button when it has onClick. */
export function Row({
  icon,
  iconColor,
  title,
  subtitle,
  detail,
  trailing,
  chevron,
  onClick,
  className = "",
}: {
  icon?: ReactNode;
  iconColor?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  detail?: ReactNode;
  trailing?: ReactNode;
  chevron?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const inner = (
    <>
      {icon && (
        <span className="p-list-icon row-icon" style={{ background: iconColor }}>
          {icon}
        </span>
      )}
      <span className="p-list-label">
        <span className="p-list-title">{title}</span>
        {subtitle && <span className="p-list-subtitle">{subtitle}</span>}
      </span>
      {detail !== undefined && <span className="p-list-detail">{detail}</span>}
      {trailing}
      {chevron && <span className="p-list-chevron chev" aria-hidden>›</span>}
    </>
  );
  return onClick ? (
    <li className={`p-list-row ${className}`} role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === "Enter" && onClick()}>
      {inner}
    </li>
  ) : (
    <li className={`p-list-row ${className}`}>{inner}</li>
  );
}

/** iOS switch. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="p-switch p-switch-touch switch" aria-label={label} onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

/** Bottom sheet with Cancel / title / Done, like iOS forms. */
export function Sheet({
  title,
  onClose,
  children,
  action,
  actionLabel = "Save",
  actionDisabled,
  cancelLabel = "Cancel",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  action?: () => void;
  actionLabel?: string;
  actionDisabled?: boolean;
  cancelLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setOpen(true));
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(t);
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <>
      <div className={`p-modal-background ${open ? "nowactive" : ""}`} onClick={onClose} />
      <div className={`p-bottom-sheet p-bottom-sheet-large sheet ${open ? "active" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="p-bottom-sheet__grabber" />
        <div className="p-bottom-sheet__header">
          <button className="bar-btn" onClick={onClose}>
            {cancelLabel}
          </button>
          <h2 className="p-bottom-sheet__title">{title}</h2>
          {action ? (
            <button className="bar-btn bar-btn-strong" onClick={action} disabled={actionDisabled}>
              {actionLabel}
            </button>
          ) : (
            <span />
          )}
        </div>
        <div className="p-bottom-sheet__body">{children}</div>
      </div>
    </>
  );
}

/** iOS alert with capsule buttons. */
export function Alert({
  title,
  message,
  yes,
  no = "Cancel",
  danger,
  onYes,
  onNo,
}: {
  title: string;
  message?: ReactNode;
  yes: string;
  no?: string | null;
  danger?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <>
      <div className={`p-modal-background alert-bg ${open ? "nowactive" : ""}`} onClick={onNo} />
      <div className={`p-alert ${open ? "active" : ""}`} role="alertdialog" aria-label={title}>
        <div className="p-alert__surface">
          <div className="p-alert__body">
            <h2 className="p-alert__title">{title}</h2>
            {message && <div className="p-alert__message">{message}</div>}
          </div>
          <div className="p-alert__actions">
            {no && (
              <button className="p-alert__action" onClick={onNo}>
                {no}
              </button>
            )}
            <button className={`p-alert__action ${danger ? "p-alert__action--destructive" : "p-alert__action--primary"}`} onClick={onYes}>
              {yes}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/** Opens the camera / photo library from any button. */
export function usePhotoPicker(onFiles: (files: File[]) => void, multiple = true) {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      multiple={multiple}
      hidden
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = "";
        if (files.length) onFiles(files);
      }}
    />
  );
  return { open: () => ref.current?.click(), input };
}

/** Big rounded tile used for the main actions. */
export function Tile({ icon, label, color, onClick, disabled }: { icon: ReactNode; label: string; color: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button className="tile" onClick={onClick} disabled={disabled}>
      <span className="tile-icon" style={{ background: color }}>
        {icon}
      </span>
      <span className="tile-label">{label}</span>
    </button>
  );
}

export function PhotoThumb({ photoId, onClick, alt }: { photoId?: string; onClick?: () => void; alt: string }) {
  const url = usePhotoURL(photoId);
  return (
    <button className="thumb" onClick={(e) => { e.stopPropagation(); onClick?.(); }} aria-label={alt} disabled={!photoId}>
      {url ? <img src={url} alt={alt} /> : null}
    </button>
  );
}

export function PhotoViewer({ photoId, onClose }: { photoId: string; onClose: () => void }) {
  const url = usePhotoURL(photoId);
  return (
    <div className="viewer" onClick={onClose}>
      {url && <img src={url} alt="Photo" />}
      <button className="viewer-close" aria-label="Close">
        <X size={22} weight="bold" />
      </button>
    </div>
  );
}

export function Spinner({ text }: { text: string }) {
  return (
    <div className="spinner-wrap">
      <div className="spinner" />
      <p>{text}</p>
    </div>
  );
}

export function EmptyState({ icon, title, message }: { icon: ReactNode; title: string; message: string }) {
  return (
    <div className="p-empty-state empty">
      <div className="p-empty-state__glyph">{icon}</div>
      <h3 className="p-empty-state__title">{title}</h3>
      <p className="p-empty-state__message">{message}</p>
    </div>
  );
}

export function useToast() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => setText(null), 2400);
    return () => clearTimeout(t);
  }, [text]);
  const node = text ? <div className="toast" role="status">{text}</div> : null;
  return { show: setText, node };
}

/** Hours: big number, − / + in half hours, and quick picks. */
export function HoursInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const n = Number(value.replace(",", ".")) || 0;
  const set = (x: number) => onChange(String(Math.max(0, Math.round(x * 4) / 4)));
  return (
    <div className="hours-box">
      <div className="hours-row">
        <button type="button" className="round-btn" onClick={() => set(n - 0.5)} aria-label="Half an hour less">
          <Minus size={24} weight="bold" />
        </button>
        <div className="hours-value">
          <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" aria-label="Hours" />
          <span>hours</span>
        </div>
        <button type="button" className="round-btn" onClick={() => set(n + 0.5)} aria-label="Half an hour more">
          <Plus size={24} weight="bold" />
        </button>
      </div>
      <div className="chips">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((h) => (
          <button type="button" key={h} className={`chip ${n === h ? "chip-on" : ""}`} onClick={() => set(h)}>
            {h}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A labelled input row inside an inset list. */
export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="p-list-row field-row">
      <span className="field-label">{label}</span>
      <span className="field-input">{children}</span>
    </li>
  );
}

/** Text box that grows with its text, so nothing is hidden. */
export function GrowText({ value, onChange, rows = 2, placeholder }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return <textarea ref={ref} className="plain-input grow-text" rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

/** Valid YYYY-MM-DD, or a best effort from D/M/Y; empty string when unknown. */
export function cleanDate(d: string): string {
  const s = (d || "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) {
    const e = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
    if (e) m = [s, e[3].length === 2 ? `20${e[3]}` : e[3], e[2], e[1]];
  }
  if (!m) return "";
  const [y, mo, da] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, da));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== da) return "";
  return `${y}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
}

/** Scroll a review card into view and flash it. */
export function showLine(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("flash");
  void el.offsetWidth;
  el.classList.add("flash");
}
