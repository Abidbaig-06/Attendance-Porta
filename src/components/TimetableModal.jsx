import React, { useState, useMemo } from "react";
import { VALID_DAYS, formatTimeRange, getSubjectColor, timeToMinutes } from "../utils/excel";
import { getDayNameFromDate } from "../data/timetable";

export default function TimetableModal({
  isOpen,
  onClose,
  timetable = [],
  currentDate,
  selectedTimetableId,
  onSelectSlot,
  onOpenTimetableManager
}) {
  const [sectionFilter, setSectionFilter] = useState("all");

  const sections = useMemo(() => {
    const set = new Set();
    timetable.forEach((e) => {
      if (e.section) set.add(e.section);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [timetable]);

  const filteredEntries = useMemo(() => {
    return timetable.filter(
      (e) =>
        sectionFilter === "all" ||
        String(e.section || "").toLowerCase() === sectionFilter.toLowerCase()
    );
  }, [timetable, sectionFilter]);

  const timeSlots = useMemo(() => {
    const map = new Map();
    filteredEntries.forEach((e) => {
      const key = `${e.startTime}-${e.endTime}`;
      if (!map.has(key)) {
        map.set(key, { key, startTime: e.startTime, endTime: e.endTime });
      }
    });
    return Array.from(map.values()).sort(
      (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
    );
  }, [filteredEntries]);

  if (!isOpen) return null;

  const activeDay = currentDate ? getDayNameFromDate(currentDate) : null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog modal-xl"
        style={{ maxWidth: "1100px", width: "95vw" }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="timetableModalTitle"
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-icon">📅</span>
            <div>
              <h3 className="modal-title" id="timetableModalTitle" style={{ margin: 0 }}>
                Weekly Timetable Quick Picker
              </h3>
              <p style={{ margin: "2px 0 0 0", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Click any class session to load its subject, time, and section&apos;s student list.
              </p>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <select
              className="input-control input-sm"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              aria-label="Filter timetable modal by section"
            >
              <option value="all">All Sections ({timetable.length})</option>
              {sections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
            <button className="modal-close-btn" onClick={onClose} aria-label="Close modal">
              &times;
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ overflowX: "auto", padding: "1rem" }}>
          {timeSlots.length === 0 ? (
            <div className="empty-state" style={{ padding: "2.5rem" }}>
              <p className="empty-title">No timetable entries available.</p>
              <p className="empty-sub">Open Timetable Management to add or import your schedule.</p>
            </div>
          ) : (
            <div className="timetable-table-wrapper">
              <table className="timetable-table">
                <thead>
                  <tr>
                    <th style={{ width: "115px" }}>Day</th>
                    {timeSlots.map((slot) => (
                      <th key={slot.key}>
                        <div className="tt-period-head">
                          {formatTimeRange(slot.startTime, slot.endTime)}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {VALID_DAYS.map((day) => {
                    const isToday = activeDay === day;
                    return (
                      <tr key={day} className={isToday ? "tr-today" : ""}>
                        <td className="tt-day-label">
                          <strong>{day}</strong>
                          {isToday && <span className="tt-today-pill">Selected Day</span>}
                        </td>
                        {timeSlots.map((slot) => {
                          const matches = filteredEntries.filter(
                            (e) =>
                              e.day === day &&
                              e.startTime === slot.startTime &&
                              e.endTime === slot.endTime
                          );

                          if (matches.length === 0) {
                            return (
                              <td key={slot.key} className="tt-slot-empty">
                                —
                              </td>
                            );
                          }

                          return (
                            <td key={slot.key} style={{ padding: "4px", verticalAlign: "top" }}>
                              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                {matches.map((entry) => {
                                  const isCurrent = String(entry.id) === String(selectedTimetableId);
                                  const accent = getSubjectColor(entry.subject, entry.color);
                                  return (
                                    <button
                                      key={entry.id}
                                      type="button"
                                      className={`tt-slot tt-slot-btn ${isCurrent ? "tt-slot-active" : ""}`}
                                      style={{ borderLeft: `3px solid ${accent}` }}
                                      onClick={() => {
                                        onSelectSlot(entry);
                                        onClose();
                                      }}
                                      title={`Load ${entry.subject} (${entry.section})`}
                                    >
                                      <div className="tt-slot-subject">{entry.subject}</div>
                                      <div className="tt-slot-meta">
                                        <span className="tt-slot-room">
                                          {entry.section} &bull; {entry.classroom}
                                        </span>
                                        {entry.faculty && (
                                          <span className="tt-slot-faculty">{entry.faculty}</span>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
            Tip: Selecting a slot automatically loads that section&apos;s students into the Attendance Dashboard.
          </span>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            {onOpenTimetableManager && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onClose();
                  onOpenTimetableManager();
                }}
              >
                ✏️ Edit Timetable
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
