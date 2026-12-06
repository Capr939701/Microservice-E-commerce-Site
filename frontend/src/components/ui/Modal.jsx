import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export function Modal({
  open,
  title,
  titleId = "modal-title",
  onClose,
  preventClose = false,
  children,
  maxWidth = "440px",
}) {
  const cardRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;

    function handleKeyDown(e) {
      if (e.key === "Escape" && !preventClose) {
        e.stopPropagation();
        onClose?.();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    const focusTimer = window.setTimeout(() => {
      cardRef.current?.focus();
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus && typeof previousFocus.focus === "function") {
        previousFocus.focus();
      }
    };
  }, [open, preventClose, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !preventClose) {
          onClose?.();
        }
      }}
    >
      <div
        ref={cardRef}
        tabIndex={-1}
        className="ui-card ui-card--padded modal-card"
        style={{ maxWidth }}
      >
        <div className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="ui-icon-btn"
            disabled={preventClose}
            onClick={onClose}
            aria-label={`Close ${title}`}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
