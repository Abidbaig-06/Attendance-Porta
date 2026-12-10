import React, { useEffect, useRef } from "react";

/**
 * Accessible confirmation modal built on the native HTML <dialog> element.
 */
export default function ConfirmDialog({
  isOpen,
  title = "Confirm Action",
  message = "",
  details = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  confirmVariant = "danger",
  isLoading = false,
  onConfirm,
  onCancel
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleCancelEvent = (e) => {
    e.preventDefault();
    if (!isLoading && onCancel) {
      onCancel();
    }
  };

  const handleBackdropClick = (e) => {
    const dialog = dialogRef.current;
    if (!dialog || isLoading) return;
    const rect = dialog.getBoundingClientRect();
    const clickedOutside =
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom;
    if (clickedOutside && onCancel) {
      onCancel();
    }
  };

  const titleId = "confirm-dialog-title";

  return (
    <dialog
      ref={dialogRef}
      className="native-dialog confirm-dialog"
      aria-labelledby={titleId}
      onCancel={handleCancelEvent}
      onClick={handleBackdropClick}
    >
      <div className="native-dialog-card">
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon" aria-hidden="true">
              {confirmVariant === "danger" ? "⚠️" : "❓"}
            </span>
            <h2 id={titleId} className="modal-title" style={{ margin: 0 }}>
              {title}
            </h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            disabled={isLoading}
            aria-label="Close confirmation dialog"
          >
            &times;
          </button>
        </div>

        <div className="modal-body">
          <p className="confirm-message">{message}</p>
          {details && <div className="confirm-details">{details}</div>}
        </div>

        <div className="modal-footer" style={{ justifyContent: "flex-end", gap: "0.75rem" }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onCancel}
            disabled={isLoading}
            autoFocus
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${
              confirmVariant === "danger"
                ? "btn-danger"
                : confirmVariant === "warning"
                  ? "btn-warning"
                  : "btn-primary"
            }`}
            onClick={onConfirm}
            disabled={isLoading}
          >
            {isLoading ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
