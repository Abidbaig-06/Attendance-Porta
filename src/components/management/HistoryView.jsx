import React, { useState, useMemo } from "react";
import ConfirmDialog from "../ConfirmDialog";
import { exportHistoryToSpreadsheet } from "../../utils/excel";

export default function HistoryView({
  sessions,
  onLoadSession,
  onDeleteSession,
  onClearHistory,
  onShowToast
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sectionFilter, setSectionFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [expandedId, setExpandedId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const uniqueSections = useMemo(() => {
    const set = new Set();
    sessions.forEach((s) => {
      if (s.section) set.add(s.section);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sessions]);

  const uniqueSubjects = useMemo(() => {
    const set = new Set();
    sessions.forEach((s) => {
      if (s.subject) set.add(s.subject);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (
        sectionFilter !== "all" &&
        String(s.section || "").toLowerCase() !== sectionFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        subjectFilter !== "all" &&
        String(s.subject || "").toLowerCase() !== subjectFilter.toLowerCase()
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchDate = s.date && s.date.toLowerCase().includes(q);
        const matchSubject = s.subject && s.subject.toLowerCase().includes(q);
        const matchSection = s.section && s.section.toLowerCase().includes(q);
        const matchAbsent =
          Array.isArray(s.absentRolls) &&
          s.absentRolls.some(
            (r) =>
              String(r.roll || r).toLowerCase().includes(q) ||
              String(r.name || "").toLowerCase().includes(q)
          );
        if (!matchDate && !matchSubject && !matchSection && !matchAbsent) {
          return false;
        }
      }
      return true;
    });
  }, [sessions, sectionFilter, subjectFilter, searchQuery]);

  const metrics = useMemo(() => {
    const count = filteredSessions.length;
    if (count === 0) return { count: 0, avgPct: "0.0", totalAbsent: 0 };
    let pctSum = 0;
    let absSum = 0;
    filteredSessions.forEach((s) => {
      pctSum += parseFloat(s.percentage) || 0;
      absSum += Number(s.absentCount) || 0;
    });
    return {
      count,
      avgPct: (pctSum / count).toFixed(1),
      totalAbsent: absSum
    };
  }, [filteredSessions]);

  const handleExportHistory = () => {
    if (filteredSessions.length === 0) {
      onShowToast("No attendance sessions to export.", "warning");
      return;
    }
    exportHistoryToSpreadsheet(filteredSessions, "Attendance_History.xlsx");
    onShowToast(`Exported Attendance_History.xlsx (${filteredSessions.length} sessions)`, "success");
  };

  return (
    <section className="management-section" aria-label="Attendance History">
      {/* Hero Header */}
      <div className="mgmt-hero-card">
        <div className="mgmt-hero-left">
          <span className="mgmt-eyebrow">Historical Audit & Snapshots</span>
          <h2 className="mgmt-title">Attendance History</h2>
          <p className="mgmt-subtitle">
            Review past attendance records with preserved student name &amp; roll snapshots,
            restore sessions, or export full Excel history reports.
          </p>
        </div>
        <div className="mgmt-hero-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={handleExportHistory}>
            📊 Export Attendance_History.xlsx
          </button>
          <button
            type="button"
            className="btn btn-danger-outline btn-sm"
            onClick={() => setConfirmClearAll(true)}
            disabled={sessions.length === 0}
          >
            🗑️ Clear History
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="analytics-bar">
        <div className="stat-card">
          <div className="stat-info">
            <span className="stat-title">Recorded Sessions</span>
            <span className="stat-value">{metrics.count}</span>
            <span className="stat-sub">Matching current filters</span>
          </div>
          <div className="stat-icon">📜</div>
        </div>
        <div className="stat-card stat-present">
          <div className="stat-info">
            <span className="stat-title">Average Attendance</span>
            <span className="stat-value">{metrics.avgPct}%</span>
            <span className="stat-sub">Across displayed sessions</span>
          </div>
          <div className="stat-icon">✓</div>
        </div>
        <div className="stat-card stat-absent">
          <div className="stat-info">
            <span className="stat-title">Total Absences</span>
            <span className="stat-value">{metrics.totalAbsent}</span>
            <span className="stat-sub">Preserved historical count</span>
          </div>
          <div className="stat-icon">✕</div>
        </div>
      </div>

      {/* Filters */}
      <div className="toolbar-section">
        <div className="search-wrapper">
          <span className="search-icon" aria-hidden="true">🔍</span>
          <input
            type="text"
            className="search-input"
            placeholder="Search by date, subject, section, or absent roll/name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search attendance history"
          />
          {searchQuery && (
            <button
              type="button"
              className="clear-search-btn"
              onClick={() => setSearchQuery("")}
              title="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        <div className="mgmt-filter-controls">
          <select
            className="input-control input-sm"
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            aria-label="Filter history by section"
          >
            <option value="all">All Sections</option>
            {uniqueSections.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>

          <select
            className="input-control input-sm"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter history by subject"
          >
            <option value="all">All Subjects</option>
            {uniqueSubjects.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* History List */}
      {filteredSessions.length === 0 ? (
        <div className="mgmt-hero-card" style={{ justifyContent: "center", textAlign: "center", padding: "3rem" }}>
          <div>
            <p className="empty-title">No attendance sessions found.</p>
            <p className="empty-sub">
              Submit attendance from the Attendance Dashboard or adjust your filters.
            </p>
          </div>
        </div>
      ) : (
        <div className="history-list">
          {filteredSessions.map((item) => {
            const isExpanded = expandedId === item.id;
            const timeDisplay =
              item.startTime && item.endTime
                ? `${item.startTime}–${item.endTime}`
                : `Period ${item.period}`;

            return (
              <div key={item.id} className="history-card history-card-elevated">
                <div className="history-card-header">
                  <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                    <span className="history-date">{item.date}</span>
                    <span className="history-period">{timeDisplay}</span>
                    <span className="tt-section-badge">{item.section || "CSE - Sec 1"}</span>
                    {item.classroom && (
                      <span className="badge-pill badge-neutral">Room {item.classroom}</span>
                    )}
                  </div>
                  <span
                    className={`history-percentage ${
                      parseFloat(item.percentage) >= 75 ? "text-success" : "text-danger"
                    }`}
                  >
                    {item.percentage}% Attendance
                  </span>
                </div>

                <div className="history-card-body">
                  <span className="history-stat">
                    <strong>Subject:</strong> {item.subject || "—"}
                  </span>
                  <span className="history-stat">
                    <strong>Total:</strong> {item.total || 0}
                  </span>
                  <span className="history-stat text-success">
                    <strong>Present:</strong> {item.presentCount}
                  </span>
                  <span className="history-stat text-danger">
                    <strong>Absent:</strong> {item.absentCount}
                  </span>
                  {item.facultyName && (
                    <span className="history-meta text-muted">
                      Faculty: {item.facultyName}
                    </span>
                  )}
                </div>

                {item.absentRolls && item.absentRolls.length > 0 && (
                  <div className="history-absent-preview">
                    <span className="text-muted text-xs">Absent ({item.absentRolls.length}):</span>{" "}
                    {item.absentRolls.map((s) => `${s.roll || s}${s.name ? ` (${s.name})` : ""}`).join(", ")}
                  </div>
                )}

                {isExpanded && (
                  <div className="history-snapshot-drawer">
                    <div className="text-xs text-muted" style={{ marginBottom: "8px" }}>
                      Preserved Snapshot Roster ({item.total} students at time of submission):
                    </div>
                    <div className="chips-container">
                      {(item.absentRolls || []).map((s) => (
                        <span key={`abs_${s.roll || s}`} className="chip chip-absent">
                          <span className="chip-roll">{s.roll || s}</span>
                          {s.name && <span className="chip-name">{s.name}</span>}
                        </span>
                      ))}
                      {(item.presentRolls || []).map((s) => (
                        <span key={`pre_${s.roll || s}`} className="chip chip-present">
                          <span className="chip-roll">{s.roll || s}</span>
                          {s.name && <span className="chip-name">{s.name}</span>}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="history-card-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onLoadSession(item)}
                    title="Restore this historical session into the Attendance Dashboard"
                  >
                    📂 Load into Portal
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                  >
                    {isExpanded ? "▲ Hide Snapshot" : "👁️ View Snapshot"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger-outline"
                    onClick={() => setDeleteTarget(item)}
                  >
                    🗑️ Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Attendance Record"
        message={
          deleteTarget
            ? `Delete attendance session for "${deleteTarget.subject}" (${deleteTarget.section}) on ${deleteTarget.date}?`
            : ""
        }
        details="This permanently removes this historical attendance record."
        confirmLabel="Delete Record"
        confirmVariant="danger"
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteSession(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        isOpen={confirmClearAll}
        title="Clear Attendance History"
        message={`Are you sure you want to delete all ${sessions.length} recorded attendance session(s)?`}
        details="This permanently clears your attendance history. Your students, sections, and timetable remain preserved."
        confirmLabel="Clear History"
        confirmVariant="danger"
        isLoading={isClearing}
        onConfirm={async () => {
          if (!onClearHistory) return;
          setIsClearing(true);
          try {
            await onClearHistory();
            setConfirmClearAll(false);
          } catch (err) {
            onShowToast(err.message || "Failed to clear attendance history", "danger");
          } finally {
            setIsClearing(false);
          }
        }}
        onCancel={() => setConfirmClearAll(false)}
      />
    </section>
  );
}
