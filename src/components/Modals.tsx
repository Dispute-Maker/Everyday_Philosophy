import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { api, ApiError } from "../api/client";

const REPORT_REASONS = [
  { value: "harassment", label: "Harassment or personal attack" },
  { value: "spam", label: "Spam or self-promotion" },
  { value: "hate", label: "Hate speech or abuse" },
  { value: "misinformation", label: "Misleading or deceptive content" },
  { value: "off-topic", label: "Unrelated or disruptive content" },
  { value: "other", label: "Other concern" },
];

interface ReportModalProps {
  open: boolean;
  targetType: "post" | "comment";
  targetId: string;
  targetLabel?: string;
  onClose: () => void;
  onSubmitted?: () => void;
}

export function ReportModal({
  open,
  targetType,
  targetId,
  targetLabel,
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const [reason, setReason] = useState("harassment");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!open) {
      setError(null);
      setSuccess(false);
      setDetails("");
      setReason("harassment");
    }
  }, [open, targetId]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.submitReport({
        targetType,
        targetId,
        reason,
        details: details.trim(),
      });
      setSuccess(true);
      onSubmitted?.();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to submit report right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="ep-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ep-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
      >
        <div className="ep-modal__header">
          <h2 className="ep-modal__title" id="report-modal-title">
            Report {targetType === "post" ? "writing" : "comment"}
          </h2>
          <button
            type="button"
            className="ep-modal__close"
            aria-label="Close report dialog"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {targetLabel && (
          <p className="editorial-help" style={{ marginBottom: "1rem" }}>
            Flagging: <strong>{targetLabel}</strong>
          </p>
        )}

        {success ? (
          <div>
            <div className="editorial-alert editorial-alert--success" role="status">
              Thank you. Your report has been received for moderation review.
            </div>
            <div className="ep-modal__actions">
              <button
                type="button"
                className="btn-editorial btn-editorial-primary btn-editorial-sm"
                onClick={onClose}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            {error && (
              <div
                className="editorial-alert editorial-alert--danger"
                role="alert"
                style={{ marginBottom: "1rem" }}
              >
                {error}
              </div>
            )}

            <div className="editorial-form-group">
              <label htmlFor="report-reason" className="editorial-label">
                Reason
              </label>
              <select
                id="report-reason"
                className="editorial-input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              >
                {REPORT_REASONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="editorial-form-group">
              <label htmlFor="report-details" className="editorial-label">
                Additional context (optional)
              </label>
              <textarea
                id="report-details"
                className="editorial-textarea"
                rows={3}
                maxLength={600}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Share any brief context that helps reviewers understand the concern..."
              />
            </div>

            <div className="ep-modal__actions">
              <button
                type="button"
                className="btn-editorial btn-editorial-ghost btn-editorial-sm"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-editorial btn-editorial-primary btn-editorial-sm"
                disabled={submitting}
              >
                {submitting ? "Submitting…" : "Submit Report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="ep-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        className="ep-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
      >
        <div className="ep-modal__header">
          <h2 className="ep-modal__title" id="confirm-modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="ep-modal__close"
            aria-label="Close confirmation dialog"
            disabled={busy}
            onClick={onCancel}
          >
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: 0, lineHeight: 1.6 }}>{description}</p>

        <div className="ep-modal__actions">
          <button
            type="button"
            className="btn-editorial btn-editorial-ghost btn-editorial-sm"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-editorial btn-editorial-sm writing-delete__confirm-btn"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
