import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePhotoURL } from "../hooks";

export function Modal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/** Hidden file input opened by a big friendly button. Lets her take a photo or pick one. */
export function PhotoButton({
  label,
  icon,
  onFiles,
  multiple,
  className = "btn btn-big",
}: {
  label: string;
  icon?: string;
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className={className} onClick={() => ref.current?.click()}>
        {icon && <span className="btn-icon">{icon}</span>}
        {label}
      </button>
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
    </>
  );
}

export function PhotoThumb({ photoId, onClick, alt }: { photoId?: string; onClick?: () => void; alt: string }) {
  const url = usePhotoURL(photoId);
  if (!photoId) return <div className="thumb thumb-empty">🧾</div>;
  return (
    <button className="thumb" onClick={onClick} aria-label={alt}>
      {url && <img src={url} alt={alt} />}
    </button>
  );
}

export function PhotoViewer({ photoId, onClose }: { photoId: string; onClose: () => void }) {
  const url = usePhotoURL(photoId);
  return (
    <div className="viewer" onClick={onClose}>
      {url && <img src={url} alt="Photo" />}
      <button className="btn viewer-close">Close</button>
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

export function Confirm({
  title,
  message,
  yes,
  no = "Cancel",
  danger,
  onYes,
  onNo,
}: {
  title: string;
  message: ReactNode;
  yes: string;
  no?: string;
  danger?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onNo}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onNo}>
            {no}
          </button>
          <button className={danger ? "btn btn-danger" : "btn btn-primary"} onClick={onYes}>
            {yes}
          </button>
        </>
      }
    >
      <div className="confirm-msg">{message}</div>
    </Modal>
  );
}

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2600);
    return () => clearTimeout(t);
  }, [onDone]);
  return <div className="toast">{text}</div>;
}

export function useToast() {
  const [text, setText] = useState<string | null>(null);
  const node = text ? <Toast text={text} onDone={() => setText(null)} /> : null;
  return { show: setText, node };
}

/** Hours picker: big number field plus quick buttons. */
export function HoursInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const n = Number(value.replace(",", ".")) || 0;
  const set = (x: number) => onChange(String(Math.max(0, Math.round(x * 4) / 4)));
  return (
    <div>
      <div className="hours-row">
        <button type="button" className="btn btn-round" onClick={() => set(n - 0.5)} aria-label="Half an hour less">
          −
        </button>
        <input
          className="input input-hours"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Hours"
        />
        <button type="button" className="btn btn-round" onClick={() => set(n + 0.5)} aria-label="Half an hour more">
          +
        </button>
      </div>
      <div className="chips">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((h) => (
          <button type="button" key={h} className={`chip ${n === h ? "chip-on" : ""}`} onClick={() => set(h)}>
            {h} h
          </button>
        ))}
      </div>
    </div>
  );
}
