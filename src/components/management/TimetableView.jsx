import React, { useMemo, useRef, useState } from "react";
import {
  DEFAULT_SHAREPOINT_TIMETABLE_URL,
  VALID_DAYS,
  parseTimetableWorkbook,
  sortNormalizedTimetableEntries
} from "../../../shared/timetableWorkbook.js";
import {
  clearAllTimetable,
  getMicrosoftLoginUrl,
  importTimetableBulk,
  logoutMicrosoft
} from "../../services/api";
import {
  computeSubjectAttendanceStats,
  getCurrentLocalMinutes,
  getTimetablePeriodState,
  getTodayLocalISO,
  getWeekdayFromDateString,
  sectionsMatch
} from "../../utils/timetableHelpers.js";
import ConfirmDialog from "../ConfirmDialog";

export default function TimetableView({
  timetableEntries = [],
  timetableMeta = {},
  microsoftAuth = {},
  availableSections = [],
  activeSection = "",
  historySessions = [],
  isSyncing = false,
  onSyncSharePoint,
  onTimetableUpdated,
  onRefreshMicrosoftStatus,
  onSelectPeriodForAttendance,
  onShowToast
}) {
  const [shareUrl, setShareUrl] = useState(
    () => timetableMeta?.sharePointUrl || microsoftAuth?.defaultShareUrl || DEFAULT_SHAREPOINT_TIMETABLE_URL
  );
  const [selectedDay, setSelectedDay] = useState("ALL");
  const [filterSection, setFilterSection] = useState(() => activeSection || "ALL");
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [uploadPreview, setUploadPreview] = useState(null);
  const [uploadError, setUploadError] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  const todayISO = getTodayLocalISO();
  const todayWeekday = getWeekdayFromDateString(todayISO);
  const nowMinutes = getCurrentLocalMinutes();

  const timetableSections = useMemo(() => {
    const seen = new Map();
    const addSec = (val) => {
      const clean = String(val || "").trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.set(clean.toLowerCase(), clean);
      }
    };
    timetableEntries.forEach((e) => addSec(e.section));
    availableSections.forEach((s) => addSec(s));
    return Array.from(seen.values()).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
    );
  }, [timetableEntries, availableSections]);

  const filteredEntries = useMemo(() => {
    return sortNormalizedTimetableEntries(
      timetableEntries.filter((entry) => {
        if (filterSection && filterSection !== "ALL" && !sectionsMatch(entry.section, filterSection)) {
          return false;
        }
        if (selectedDay && selectedDay !== "ALL" && entry.day !== selectedDay) {
          return false;
        }
        return true;
      })
    );
  }, [timetableEntries, filterSection, selectedDay]);

  const entriesByDay = useMemo(() => {
    const daysToShow = selectedDay === "ALL" ? VALID_DAYS : [selectedDay];
    return daysToShow.map((day) => ({
      day,
      isToday: day === todayWeekday,
      items: filteredEntries.filter((e) => e.day === day)
    }));
  }, [filteredEntries, selectedDay, todayWeekday]);

  const subjectStats = useMemo(
    () => computeSubjectAttendanceStats(historySessions, timetableEntries),
    [historySessions, timetableEntries]
  );

  const subjectStatsMap = useMemo(() => {
    const map = {};
    subjectStats.forEach((st) => {
      map[st.subject.toLowerCase()] = st;
    });
    return map;
  }, [subjectStats]);

  const handleMicrosoftSignIn = async () => {
    try {
      const res = await getMicrosoftLoginUrl();
      if (!res?.authUrl) {
        onShowToast(res?.error || "Microsoft OAuth is not configured on the server.", "error");
        return;
      }

      const popup = window.open(
        res.authUrl,
        "ms-oauth-popup",
        "width=540,height=680,menubar=no,toolbar=no"
      );

      if (!popup) {
        window.location.href = res.authUrl;
        return;
      }

      const onMsg = async (event) => {
        if (event.data?.type !== "ms-auth-complete") return;
        window.removeEventListener("message", onMsg);
        await onRefreshMicrosoftStatus?.();
        if (event.data.success) {
          onShowToast(
            `Connected Microsoft account (${event.data.accountEmail || event.data.accountName || "Signed In"})`,
            "success"
          );
          await onSyncSharePoint?.({ shareUrl, force: true });
        } else {
          onShowToast(event.data.error || "Microsoft sign-in failed.", "error");
        }
      };
      window.addEventListener("message", onMsg);
    } catch (err) {
      const missing = err?.payload?.missingEnvVars?.length
        ? ` Missing: ${err.payload.missingEnvVars.join(", ")}.`
        : "";
      onShowToast((err.message || "Microsoft sign-in unavailable.") + missing, "error");
    }
  };

  const handleMicrosoftSignOut = async () => {
    try {
      await logoutMicrosoft();
      await onRefreshMicrosoftStatus?.();
      onShowToast("Disconnected Microsoft account.", "info");
    } catch (err) {
      onShowToast(err.message || "Failed to disconnect Microsoft account.", "error");
    }
  };

  const handleWorkbookFile = async (file) => {
    if (!file) return;
    setUploadError("");
    setUploadPreview(null);

    try {
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      if (!["xlsx", "xls", "csv"].includes(ext)) {
        throw new Error("Please select an .xlsx, .xls, or .csv timetable workbook.");
      }

      const buffer = await file.arrayBuffer();
      const parsed = parseTimetableWorkbook(buffer);
      if (!parsed.entries || parsed.entries.length === 0) {
        throw new Error(
          "No timetable periods were detected in this file. Ensure weekdays (Monday–Saturday) and time/period headers or tabular columns exist."
        );
      }

      setUploadPreview({
        fileName: file.name,
        entries: parsed.entries,
        sectionsDetected: parsed.sectionsDetected,
        sheetsScanned: parsed.sheetsScanned,
        sheetSummaries: parsed.sheetSummaries,
        legendCount: parsed.legendCount
      });
    } catch (err) {
      setUploadError(err.message || "Unable to read timetable spreadsheet.");
    }
  };

  const handleConfirmUploadImport = async () => {
    if (!uploadPreview?.entries?.length) return;
    setIsImporting(true);
    try {
      const res = await importTimetableBulk({
        mode: "replace",
        targetSection: "ALL",
        entries: uploadPreview.entries,
        meta: {
          sourceType: "excel-upload",
          workbookName: uploadPreview.fileName,
          sheetsScanned: uploadPreview.sheetsScanned,
          sharePointUrl: shareUrl
        }
      });

      onShowToast(
        res?.message || `Imported ${uploadPreview.entries.length} timetable period(s).`,
        "success"
      );
      setUploadPreview(null);
      setShowUploadPanel(false);
      await onTimetableUpdated?.(res?.data, res?.meta);
    } catch (err) {
      onShowToast(err.message || "Failed to save uploaded timetable.", "error");
    } finally {
      setIsImporting(false);
    }
  };

  const handleConfirmClearTimetable = async () => {
    setConfirmClearOpen(false);
    try {
      const res = await clearAllTimetable();
      onShowToast(res?.message || "Cleared timetable entries.", "info");
      await onTimetableUpdated?.([], { ...timetableMeta, entriesCount: 0 });
    } catch (err) {
      onShowToast(err.message || "Failed to clear timetable.", "error");
    }
  };

  return (
    <section className="management-section" aria-label="College Timetable and SharePoint Sync">
      {/* Hero Card */}
      <div className="mgmt-hero-card">
        <div>
          <span className="mgmt-eyebrow">SHAREPOINT GRAPH SYNC &amp; WEEKLY SCHEDULE</span>
          <h2 className="mgmt-title">College Timetable</h2>
          <p className="mgmt-subtitle">
            Synchronize directly from Microsoft SharePoint or upload the Excel workbook manually. Existing attendance records and history are always preserved.
          </p>
        </div>

        <div className="mgmt-hero-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onSyncSharePoint?.({ shareUrl, force: true })}
            disabled={isSyncing}
          >
            {isSyncing ? "⏳ Syncing..." : "🔄 Refresh Timetable"}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowUploadPanel((prev) => !prev)}
          >
            📤 {showUploadPanel ? "Hide Excel Fallback" : "Upload .xlsx Fallback"}
          </button>
          {timetableEntries.length > 0 && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => setConfirmClearOpen(true)}
            >
              🗑️ Clear Timetable
            </button>
          )}
        </div>
      </div>

      {/* SharePoint Connection & Sync Status Card */}
      <div className="excel-studio-card">
        <div className="sp-sync-header">
          <div>
            <h3 className="sp-sync-title">Microsoft SharePoint Excel Source</h3>
            <p className="sp-sync-desc">
              {microsoftAuth?.configured
                ? microsoftAuth?.authenticated
                  ? `Connected as ${microsoftAuth.accountName || microsoftAuth.accountEmail || "Microsoft User"}`
                  : "Sign in with your university Microsoft account to sync updates directly from SharePoint."
                : "Microsoft Entra ID OAuth is not configured on this server yet — use the Excel (.xlsx) upload fallback below or add MICROSOFT_CLIENT_ID in .env."}
            </p>
          </div>

          <div className="sp-auth-actions">
            {microsoftAuth?.authenticated ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleMicrosoftSignOut}
              >
                Disconnect Microsoft
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-ms-oauth"
                onClick={handleMicrosoftSignIn}
                title="Sign in with Microsoft Entra ID"
              >
                🔐 Sign in with Microsoft
              </button>
            )}
          </div>
        </div>

        <div className="sp-url-row">
          <input
            type="url"
            className="input-control sp-url-input"
            value={shareUrl}
            onChange={(e) => setShareUrl(e.target.value)}
            placeholder="https://...sharepoint.com/..."
            aria-label="SharePoint Timetable Excel URL"
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onSyncSharePoint?.({ shareUrl, force: false })}
            disabled={isSyncing}
          >
            Check for Updates
          </button>
        </div>

        <div className="sp-meta-strip">
          <span>
            <strong>Source:</strong>{" "}
            {timetableMeta?.workbookName
              ? `${timetableMeta.workbookName} (${timetableMeta.sourceType || "cached"})`
              : "Not synced yet"}
          </span>
          {timetableMeta?.lastSyncedAt && (
            <span>
              <strong>Last Synced:</strong> {new Date(timetableMeta.lastSyncedAt).toLocaleString()}
            </span>
          )}
          <span>
            <strong>Periods Loaded:</strong> {timetableEntries.length}
          </span>
        </div>

        {timetableMeta?.lastSyncStatus === "error" && timetableMeta?.lastSyncError && (
          <div className="alert-banner alert-warning" role="status" style={{ marginTop: "0.75rem" }}>
            <span>
              <strong>SharePoint Sync Notice:</strong> {timetableMeta.lastSyncError}
              {timetableEntries.length > 0 ? " Showing last saved timetable." : ""}
            </span>
          </div>
        )}
      </div>

      {/* Excel Upload Fallback Studio */}
      {showUploadPanel && (
        <div className="excel-studio-card">
          <div className="excel-studio-header">
            <div>
              <h3 style={{ margin: 0 }}>Manual Excel (.xlsx / .xls / .csv) Fallback</h3>
              <p className="text-sm text-muted" style={{ margin: "4px 0 0 0" }}>
                Automatically detects worksheets, stacked section grids, period numbers, times, faculty legends, and free periods without touching attendance history.
              </p>
            </div>
            <button
              type="button"
              className="modal-close-btn"
              onClick={() => setShowUploadPanel(false)}
              aria-label="Close Excel fallback"
            >
              &times;
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            style={{ display: "none" }}
            onChange={(e) => {
              handleWorkbookFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          <div
            className={`dropzone-box ${dragActive ? "dropzone-active" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleWorkbookFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <div className="dropzone-icon">📊</div>
            <p className="dropzone-title">Drop your college timetable Excel file here or click to browse</p>
            <p className="dropzone-sub">Supports multi-sheet section workbooks, merged cells, and tabular schedules</p>
          </div>

          {uploadError && (
            <div className="alert-banner alert-danger" style={{ marginTop: "0.75rem" }}>
              {uploadError}
            </div>
          )}

          {uploadPreview && (
            <div className="tt-upload-preview">
              <div className="preview-summary-bar">
                <div>
                  <strong>{uploadPreview.fileName}</strong> &bull; Detected{" "}
                  <strong>{uploadPreview.entries.length}</strong> periods across{" "}
                  <strong>{uploadPreview.sectionsDetected.length}</strong> section(s) (
                  {uploadPreview.sectionsDetected.join(", ")})
                </div>
                <div className="import-footer-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setUploadPreview(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleConfirmUploadImport}
                    disabled={isImporting}
                  >
                    {isImporting ? "Saving..." : `Save ${uploadPreview.entries.length} Periods`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Weekly Filter Controls (Monday–Saturday) */}
      <div className="toolbar-section">
        <div className="day-nav-pills" role="tablist" aria-label="Weekday Navigation">
          <button
            type="button"
            className={`filter-btn ${selectedDay === "ALL" ? "active" : ""}`}
            onClick={() => setSelectedDay("ALL")}
          >
            Mon–Sat
          </button>
          {VALID_DAYS.map((day) => (
            <button
              key={day}
              type="button"
              className={`filter-btn ${selectedDay === day ? "active" : ""}`}
              onClick={() => setSelectedDay(day)}
            >
              {day.slice(0, 3)}
              {day === todayWeekday ? " •" : ""}
            </button>
          ))}
        </div>

        <div className="mgmt-filter-controls">
          <label htmlFor="ttSectionFilter" className="control-label" style={{ fontSize: "0.75rem" }}>
            SECTION:
          </label>
          <select
            id="ttSectionFilter"
            className="input-control input-sm"
            value={filterSection}
            onChange={(e) => setFilterSection(e.target.value)}
          >
            <option value="ALL">All Sections ({timetableEntries.length})</option>
            {timetableSections.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Weekly Mon–Sat Timetable Grid */}
      {timetableEntries.length === 0 ? (
        <div className="mgmt-hero-card" style={{ justifyContent: "center", textAlign: "center", padding: "2.5rem 1.5rem" }}>
          <div>
            <p className="empty-title">No timetable entries saved yet.</p>
            <p className="empty-sub">
              Click <strong>Sign in with Microsoft</strong> above to sync from SharePoint, or click{" "}
              <strong>Upload .xlsx Fallback</strong> to import your timetable file directly.
            </p>
          </div>
        </div>
      ) : (
        <div className={`weekly-grid-board ${selectedDay !== "ALL" ? "single-day-board" : ""}`}>
          {entriesByDay.map(({ day, isToday, items }) => (
            <div key={day} className={`weekly-day-column ${isToday ? "is-today-column" : ""}`}>
              <div className="weekly-day-header">
                <div className="weekly-day-title-row">
                  <h3 className="weekly-day-title">{day}</h3>
                  {isToday && <span className="tt-today-tag">Today</span>}
                </div>
                <span className="weekly-day-count">{items.length} slots</span>
              </div>

              <div className="weekly-day-slots">
                {items.length === 0 ? (
                  <p className="weekly-day-empty">No classes scheduled</p>
                ) : (
                  items.map((entry) => {
                    const statusInfo = isToday
                      ? getTimetablePeriodState(entry, todayISO, historySessions, nowMinutes)
                      : {
                          state: entry.isFreePeriod ? "free" : "upcoming",
                          label: entry.isFreePeriod ? "Free Period" : "Scheduled",
                          recordedSession: null
                        };
                    const isFree = statusInfo.state === "free";
                    const timeLabel =
                      entry.startTime && entry.endTime
                        ? `${entry.startTime}–${entry.endTime}`
                        : entry.startTime || entry.endTime || "";

                    return (
                      <div
                        key={entry.id}
                        className={`weekly-slot-card state-${statusInfo.state}`}
                        style={{ "--tt-accent": entry.color || "#2563eb" }}
                      >
                        <div className="weekly-slot-top">
                          <span className="tt-period-num">
                            {entry.period ? `P${entry.periodRange || entry.period}` : "Class"}
                          </span>
                          {filterSection === "ALL" && entry.section && (
                            <span className="tt-period-sec">{entry.section}</span>
                          )}
                          <span className={`tt-state-badge state-${statusInfo.state}`}>
                            {statusInfo.label}
                          </span>
                        </div>

                        <div className="weekly-slot-subject">
                          <strong>{entry.subject}</strong>
                          {entry.subjectCode && (
                            <span className="tt-subject-code">{entry.subjectCode}</span>
                          )}
                        </div>

                        {(timeLabel || entry.classroom || entry.faculty) && (
                          <div className="weekly-slot-meta">
                            {timeLabel && <span>🕒 {timeLabel}</span>}
                            {entry.classroom && <span>📍 {entry.classroom}</span>}
                            {entry.faculty && <span>👤 {entry.faculty}</span>}
                          </div>
                        )}

                        {!isFree && (
                          <div className="weekly-slot-actions">
                            <button
                              type="button"
                              className="btn btn-xs btn-primary"
                              onClick={() => onSelectPeriodForAttendance?.(entry, isToday ? todayISO : null)}
                            >
                              📋 Take Attendance
                            </button>
                            {subjectStatsMap[entry.subject.toLowerCase()] && (
                              <span className="tt-sub-avg">
                                Avg {subjectStatsMap[entry.subject.toLowerCase()].percentage}%
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Per-Subject Attendance Percentage Summary */}
      <div className="excel-studio-card">
        <div className="sp-sync-header">
          <div>
            <h3 className="sp-sync-title">Subject-wise Attendance Summary</h3>
            <p className="sp-sync-desc">
              Attendance percentage tracked separately per subject across recorded sessions (free periods and cancelled classes are excluded).
            </p>
          </div>
        </div>

        {subjectStats.length === 0 ? (
          <p className="text-sm text-muted" style={{ margin: "0.5rem 0 0 0" }}>
            No recorded attendance sessions yet. Mark attendance from Today&apos;s Timetable or the Attendance Dashboard to view subject statistics.
          </p>
        ) : (
          <div className="subject-stats-grid">
            {subjectStats.map((st) => (
              <div key={st.subject} className="subject-stat-tile">
                <div className="subject-stat-head">
                  <strong className="subject-stat-name">{st.subject}</strong>
                  {st.subjectCode && <span className="tt-subject-code">{st.subjectCode}</span>}
                </div>
                <div className="subject-stat-metrics">
                  <span
                    className={`subject-stat-pct ${
                      Number(st.percentage) >= 75 ? "text-success" : "text-danger"
                    }`}
                  >
                    {st.percentage}%
                  </span>
                  <span className="text-xs text-muted">
                    {st.sessionsCount} class{st.sessionsCount === 1 ? "" : "es"} &bull; {st.totalPresent}/{st.totalStrength} present
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmClearOpen}
        title="Clear Synchronized Timetable?"
        message="This removes all stored timetable entries from the portal. Recorded attendance history and students will NOT be deleted."
        confirmLabel="Clear Timetable"
        confirmVariant="danger"
        onConfirm={handleConfirmClearTimetable}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </section>
  );
}
