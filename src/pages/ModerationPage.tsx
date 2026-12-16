import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { ConfirmDialog } from "../components/Modals";
import type { ReportItem } from "../types";
import { formatShortDate } from "../utils/editorial";

const STATUS_FILTERS = [
  { value: "pending", label: "Pending" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
  { value: "all", label: "All" },
] as const;

export function ModerationPage() {
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removeConfirmTarget, setRemoveConfirmTarget] =
    useState<ReportItem | null>(null);

  const loadReports = useCallback(async (filter: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminReports(filter);
      setReports(res.reports);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to load moderation queue."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports(statusFilter);
  }, [statusFilter, loadReports]);

  async function handleAction(
    report: ReportItem,
    status: "resolved" | "dismissed",
    removeTarget: boolean
  ) {
    if (busyId) return;
    setBusyId(report._id);
    setError(null);
    setNotice(null);
    try {
      await api.resolveAdminReport(report._id, {
        status,
        removeTarget,
        resolutionNote: removeTarget
          ? "Removed by moderator"
          : status === "resolved"
            ? "Reviewed by moderator"
            : "Dismissed by moderator",
      });
      setRemoveConfirmTarget(null);
      setNotice(
        removeTarget
          ? "Reported content removed and report resolved."
          : status === "resolved"
            ? "Report marked as resolved."
            : "Report dismissed."
      );
      await loadReports(statusFilter);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to update report."
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="editorial-main" id="main-content">
      <section className="profile-banner" aria-labelledby="moderation-heading">
        <div className="page-container">
          <div className="profile-banner__layout">
            <div className="profile-banner__copy">
              <p className="profile-banner__kicker">Community Stewardship</p>
              <h1 className="profile-banner__title" id="moderation-heading">
                Moderation Queue
              </h1>
              <p className="author-bio">
                Review reported essays and comments calmly and transparently.
              </p>
            </div>

            <div className="folio-tabs" role="tablist" aria-label="Filter reports">
              {STATUS_FILTERS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === opt.value}
                  className={`folio-tabs__link ${
                    statusFilter === opt.value ? "is-active" : ""
                  }`}
                  style={{
                    background: "transparent",
                    border: 0,
                    cursor: "pointer",
                  }}
                  onClick={() => setStatusFilter(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="page-container">
          {notice && (
            <div
              className="editorial-alert editorial-alert--success writings-notice"
              role="status"
            >
              {notice}
            </div>
          )}

          {error && (
            <div
              className="editorial-alert editorial-alert--danger writings-notice"
              role="alert"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="ep-loading-state">Loading reports…</div>
          ) : reports.length === 0 ? (
            <div className="empty-state">
              <h2 className="empty-state__title">
                No {statusFilter === "all" ? "" : statusFilter} reports
              </h2>
              <p className="empty-state__description">
                The queue is clear. Flagged posts and comments will appear here
                for review.
              </p>
            </div>
          ) : (
            <div className="ep-moderation-list">
              {reports.map((report) => (
                <article className="ep-moderation-item" key={report._id}>
                  <div className="ep-moderation-item__top">
                    <div className="ep-moderation-item__meta">
                      <span
                        className={`ep-moderation-badge is-${report.status}`}
                      >
                        {report.status}
                      </span>
                      <span>
                        Target:{" "}
                        <strong>
                          {report.targetType === "post" ? "Essay" : "Comment"}
                        </strong>
                      </span>
                      <span>&middot;</span>
                      <span>
                        Reason: <strong>{report.reason}</strong>
                      </span>
                      <span>&middot;</span>
                      <span>
                        Reported by{" "}
                        {report.reporterId?.fullName || "Member"}
                      </span>
                      {formatShortDate(report.createdAt) && (
                        <>
                          <span>&middot;</span>
                          <span>{formatShortDate(report.createdAt)}</span>
                        </>
                      )}
                    </div>

                    {report.blogId && report.targetExists && (
                      <Link
                        className="editorial-link--muted"
                        to={`/blog/${report.blogId}`}
                      >
                        View context &rarr;
                      </Link>
                    )}
                  </div>

                  <div className="ep-moderation-item__preview">
                    <div style={{ fontSize: "0.78rem", opacity: 0.72, marginBottom: "0.3rem" }}>
                      Author: {report.targetAuthorName}
                      {!report.targetExists ? " (Content already removed)" : ""}
                    </div>
                    <div>{report.targetPreview}</div>
                  </div>

                  {report.details && (
                    <p
                      style={{
                        margin: 0,
                        fontSize: "0.875rem",
                        color: "var(--color-text-secondary)",
                      }}
                    >
                      Reporter note: &ldquo;{report.details}&rdquo;
                    </p>
                  )}

                  {report.status === "pending" ? (
                    <div className="ep-moderation-item__actions">
                      <button
                        type="button"
                        className="btn-editorial btn-editorial-secondary btn-editorial-sm"
                        disabled={busyId === report._id}
                        onClick={() => handleAction(report, "dismissed", false)}
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        className="btn-editorial btn-editorial-primary btn-editorial-sm"
                        disabled={busyId === report._id}
                        onClick={() => handleAction(report, "resolved", false)}
                      >
                        Resolve (Keep)
                      </button>
                      {report.targetExists && (
                        <button
                          type="button"
                          className="btn-editorial btn-editorial-danger btn-editorial-sm"
                          disabled={busyId === report._id}
                          onClick={() => setRemoveConfirmTarget(report)}
                        >
                          Remove Content &amp; Resolve
                        </button>
                      )}
                    </div>
                  ) : (
                    report.resolutionNote && (
                      <p className="editorial-help" style={{ margin: 0 }}>
                        Resolution: {report.resolutionNote}
                        {report.reviewedBy?.fullName
                          ? ` — by ${report.reviewedBy.fullName}`
                          : ""}
                      </p>
                    )
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(removeConfirmTarget)}
        title="Remove reported content?"
        description={
          removeConfirmTarget
            ? `This will permanently delete the reported ${removeConfirmTarget.targetType} by ${removeConfirmTarget.targetAuthorName} and mark the report resolved.`
            : ""
        }
        confirmLabel="Remove content"
        busy={Boolean(busyId)}
        onConfirm={() =>
          removeConfirmTarget &&
          handleAction(removeConfirmTarget, "resolved", true)
        }
        onCancel={() => setRemoveConfirmTarget(null)}
      />
    </main>
  );
}
