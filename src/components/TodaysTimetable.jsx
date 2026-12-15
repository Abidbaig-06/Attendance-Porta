import React, { useEffect, useMemo, useState } from "react";
import { sortNormalizedTimetableEntries } from "../../shared/timetableWorkbook.js";
import {
  getCurrentLocalMinutes,
  getTimetablePeriodState,
  getWeekdayFromDateString,
  sectionsMatch
} from "../utils/timetableHelpers.js";

export default function TodaysTimetable({
  date,
  section,
  selectedPeriod,
  selectedSubject,
  activeTimetableEntryId,
  timetableEntries = [],
  timetableMeta = {},
  historySessions = [],
  subjectStatsMap = {},
  isSyncing = false,
  onSelectPeriodEntry,
  onRefreshTimetable,
  onOpenTimetableView
}) {
  const [nowMinutes, setNowMinutes] = useState(() => getCurrentLocalMinutes());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMinutes(getCurrentLocalMinutes());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const weekday = useMemo(() => getWeekdayFromDateString(date), [date]);

  const todaysPeriods = useMemo(() => {
    const matching = timetableEntries.filter((entry) => {
      if (entry.day !== weekday) return false;
      if (!section || section === "ALL") return true;
      return sectionsMatch(entry.section, section);
    });
    return sortNormalizedTimetableEntries(matching);
  }, [timetableEntries, weekday, section]);

  const showSectionBadge = !section || section === "ALL";
  const hasAnyTimetable = timetableEntries.length > 0;
  const hasSyncError = timetableMeta?.lastSyncStatus === "error" && timetableMeta?.lastSyncError;

  return (
    <section className="todays-timetable-card" aria-label="Today's Timetable">
      <div className="todays-tt-header">
        <div className="todays-tt-title-group">
          <h2 className="todays-tt-title">
            <span aria-hidden="true">📅</span>
            <span>Today&apos;s Timetable</span>
            <span className="todays-tt-day-pill">{weekday}</span>
            {section && section !== "ALL" && (
              <span className="todays-tt-sec-pill">Section {section}</span>
            )}
          </h2>
          <p className="todays-tt-subtitle">
            {hasAnyTimetable
              ? `${todaysPeriods.length} period${todaysPeriods.length === 1 ? "" : "s"} scheduled • Select a period to load its subject & mark attendance`
              : "Connect Microsoft SharePoint or upload your Excel timetable to see today's classes."}
          </p>
        </div>

        <div className="todays-tt-actions">
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => onRefreshTimetable?.()}
            disabled={isSyncing}
            title="Refresh timetable from SharePoint or cached store"
          >
            {isSyncing ? "⏳ Refreshing..." : "🔄 Refresh Timetable"}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => onOpenTimetableView?.()}
            title="Open weekly Monday–Saturday timetable, SharePoint OAuth & Excel upload"
          >
            {hasAnyTimetable ? "🗓️ Weekly View" : "📤 Connect / Upload"}
          </button>
        </div>
      </div>

      {hasSyncError && hasAnyTimetable && (
        <div className="tt-sync-warning-strip" role="status">
          <span>
            ⚠️ Showing last synchronized timetable
            {timetableMeta?.lastSyncedAt
              ? ` (${new Date(timetableMeta.lastSyncedAt).toLocaleString()})`
              : ""}: {timetableMeta.lastSyncError}
          </span>
        </div>
      )}

      {!hasAnyTimetable ? (
        <div className="todays-tt-empty">
          <p className="todays-tt-empty-title">No timetable synchronized yet</p>
          <p className="todays-tt-empty-sub">
            Sign in with Microsoft SharePoint or upload the college .xlsx workbook manually to populate periods automatically.
          </p>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onOpenTimetableView?.()}
          >
            🗓️ Open Timetable Sync &amp; Upload
          </button>
        </div>
      ) : todaysPeriods.length === 0 ? (
        <div className="todays-tt-empty">
          <p className="todays-tt-empty-title">
            No classes scheduled on {weekday}
            {section && section !== "ALL" ? ` for Section ${section}` : ""}
          </p>
          <p className="todays-tt-empty-sub">
            Try switching section or open the Weekly View to inspect Monday–Saturday schedules.
          </p>
        </div>
      ) : (
        <div className="todays-tt-grid">
          {todaysPeriods.map((entry) => {
            const statusInfo = getTimetablePeriodState(entry, date, historySessions, nowMinutes);
            const isFree = statusInfo.state === "free";
            const isSelected =
              !isFree &&
              ((activeTimetableEntryId && String(activeTimetableEntryId) === String(entry.id)) ||
                (String(selectedPeriod || "") === String(entry.period || "") &&
                  selectedSubject &&
                  entry.subject &&
                  selectedSubject.trim().toLowerCase() === entry.subject.trim().toLowerCase() &&
                  sectionsMatch(section, entry.section)));

            const subKey = String(entry.subject || "").trim().toLowerCase();
            const subStat = !isFree ? subjectStatsMap[subKey] : null;
            const timeLabel =
              entry.startTime && entry.endTime
                ? `${entry.startTime}–${entry.endTime}`
                : entry.startTime || entry.endTime || "";

            const CardTag = isFree ? "div" : "button";

            return (
              <CardTag
                key={entry.id}
                type={isFree ? undefined : "button"}
                onClick={isFree ? undefined : () => onSelectPeriodEntry?.(entry)}
                className={`tt-period-card state-${statusInfo.state} ${isSelected ? "is-selected" : ""}`}
                style={{ "--tt-accent": entry.color || "#2563eb" }}
                aria-pressed={isFree ? undefined : isSelected}
              >
                <div className="tt-period-top">
                  <div className="tt-period-badges">
                    {entry.period && (
                      <span className="tt-period-num">
                        Period {entry.periodRange || entry.period}
                      </span>
                    )}
                    {showSectionBadge && entry.section && (
                      <span className="tt-period-sec">{entry.section}</span>
                    )}
                  </div>
                  <span className={`tt-state-badge state-${statusInfo.state}`}>
                    {statusInfo.state === "ongoing" && <span className="tt-live-dot" aria-hidden="true" />}
                    {statusInfo.label}
                  </span>
                </div>

                <div className="tt-period-subject-row">
                  <span className="tt-period-subject">{entry.subject}</span>
                  {entry.subjectCode && (
                    <span className="tt-subject-code">{entry.subjectCode}</span>
                  )}
                </div>

                {(entry.faculty || entry.classroom || timeLabel) && (
                  <div className="tt-period-meta">
                    {timeLabel && <span>🕒 {timeLabel}</span>}
                    {entry.classroom && <span>📍 {entry.classroom}</span>}
                    {entry.faculty && <span>👤 {entry.faculty}</span>}
                  </div>
                )}

                {!isFree && (
                  <div className="tt-period-footer">
                    {statusInfo.recordedSession ? (
                      <span className="tt-att-recorded">
                        ✓ Marked ({statusInfo.recordedSession.percentage}%)
                      </span>
                    ) : (
                      <span className="tt-att-pending">
                        {isSelected ? "Active on Dashboard" : "Tap to Mark Attendance"}
                      </span>
                    )}
                    {subStat && (
                      <span className="tt-sub-avg" title={`${subStat.sessionsCount} recorded class(es)`}>
                        Subject Avg: {subStat.percentage}%
                      </span>
                    )}
                  </div>
                )}
              </CardTag>
            );
          })}
        </div>
      )}
    </section>
  );
}
