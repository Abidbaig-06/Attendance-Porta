import React, { useMemo } from "react";
import FacultyWhatsAppSelect from "./FacultyWhatsAppSelect";
import { getDayNameFromDate, getDynamicSessionsForDate } from "../data/timetable";
import { formatTimeRange, stripSubjectSessionType } from "../utils/excel";

export default function SessionBar({
  date,
  onChangeDate,
  timetable,
  selectedTimetableId,
  onSelectPeriod,
  period,
  startTime,
  endTime,
  classroom,
  subject,
  onChangeSubject,
  section,
  onChangeSection,
  availableSections,
  studentCount,
  onOpenTimetable,
  facultyContacts,
  selectedFacultyId,
  onChangeFacultyId,
  customFacultyPhone,
  onChangeCustomFacultyPhone,
  onOpenManageFaculty,
  autoSendWhatsApp,
  onToggleAutoSendWhatsApp,
  onMarkAll,
  onInvert,
  onClearAll
}) {
  const dayName = useMemo(() => getDayNameFromDate(date), [date]);

  // Prefer sessions for the active section on this day; fall back to all sessions on this day
  const daySessions = useMemo(() => {
    const sectionSessions =
      section && section !== "ALL"
        ? getDynamicSessionsForDate(timetable, date, section)
        : [];
    if (sectionSessions.length > 0) return sectionSessions;
    return getDynamicSessionsForDate(timetable, date, "all");
  }, [timetable, date, section]);

  const periodOptions = useMemo(() => {
    if (daySessions.length === 0) {
      return Array.from({ length: 8 }, (_, idx) => ({
        value: String(idx + 1),
        label: String(idx + 1),
        entry: null
      }));
    }
    return daySessions.map((entry, idx) => {
      const pNum = String(idx + 1);
      const cleanSub = stripSubjectSessionType(entry.subject);
      return {
        value: pNum,
        label: `${pNum} — ${cleanSub}`,
        entry
      };
    });
  }, [daySessions]);

  const selectedPeriodValue = useMemo(() => {
    if (selectedTimetableId) {
      const matched = periodOptions.find(
        (opt) => opt.entry && String(opt.entry.id) === String(selectedTimetableId)
      );
      if (matched) return matched.value;
    }
    const cleanNum = String(period || "1").split(/[^0-9]/)[0] || "1";
    return periodOptions.some((o) => o.value === cleanNum) ? cleanNum : periodOptions[0]?.value || "1";
  }, [periodOptions, selectedTimetableId, period]);

  const uniqueSubjects = useMemo(() => {
    const set = new Set();
    if (subject) set.add(subject);
    timetable.forEach((e) => {
      if (e.subject) set.add(stripSubjectSessionType(e.subject));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [timetable, subject]);

  const timeDisplay = startTime && endTime ? formatTimeRange(startTime, endTime) : "";

  return (
    <section className="session-bar" aria-label="Session Information">
      {/* Active Session Context Banner */}
      <div className="session-context-banner">
        <div className="session-context-pills">
          <span className="ctx-pill ctx-pill-day">
            📅 {date} ({dayName})
          </span>
          <span className="ctx-pill ctx-pill-time">
            🔢 Period {selectedPeriodValue}
            {timeDisplay ? ` (${timeDisplay})` : ""}
          </span>
          <span className="ctx-pill ctx-pill-subject">📘 {subject || "Select Subject"}</span>
          <span className="ctx-pill ctx-pill-section">🏫 Section: {section || "All"}</span>
          {classroom && <span className="ctx-pill ctx-pill-room">Room {classroom}</span>}
        </div>
        <div className="session-context-roster">
          Loaded <strong>{studentCount}</strong> student{studentCount === 1 ? "" : "s"} for{" "}
          <strong>{section || "All Sections"}</strong>
        </div>
      </div>

      <div className="session-inputs">
        {/* Date Control */}
        <div className="control-group">
          <label htmlFor="dateInput" className="control-label">DATE :</label>
          <input
            type="date"
            id="dateInput"
            className="input-control"
            value={date}
            onChange={(e) => onChangeDate(e.target.value)}
          />
        </div>

        {/* Period Number Selector (1, 2, 3, 4, 5...) */}
        <div className="control-group">
          <label htmlFor="periodSelect" className="control-label">PERIOD :</label>
          <select
            id="periodSelect"
            className="input-control period-select"
            style={{ minWidth: "150px", maxWidth: "250px" }}
            value={selectedPeriodValue}
            onChange={(e) => {
              const val = e.target.value;
              const opt = periodOptions.find((o) => o.value === val);
              onSelectPeriod({
                periodNumber: val,
                entry: opt?.entry || null
              });
            }}
          >
            {periodOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-timetable-quick"
            onClick={onOpenTimetable}
            title="View full weekly timetable grid"
          >
            🗓️ Grid
          </button>
        </div>

        {/* Section Selector */}
        <div className="control-group">
          <label htmlFor="sectionSelect" className="control-label">SECTION :</label>
          <select
            id="sectionSelect"
            className="input-control"
            value={section}
            onChange={(e) => onChangeSection(e.target.value)}
          >
            <option value="ALL">All Sections</option>
            {availableSections.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
            {section && section !== "ALL" && !availableSections.includes(section) && (
              <option value={section}>{section}</option>
            )}
          </select>
        </div>

        {/* Subject (Auto-updated from Period, editable if needed) */}
        <div className="control-group">
          <label htmlFor="subjectSelect" className="control-label">SUBJECT :</label>
          <input
            id="subjectSelect"
            type="text"
            list="dashboard-subject-list"
            className="input-control subject-select"
            value={subject}
            onChange={(e) => onChangeSubject(e.target.value)}
            placeholder="Subject name..."
          />
          <datalist id="dashboard-subject-list">
            {uniqueSubjects.map((sub) => (
              <option key={sub} value={sub} />
            ))}
          </datalist>
        </div>

        {/* Faculty WhatsApp Selector */}
        <FacultyWhatsAppSelect
          contacts={facultyContacts}
          selectedId={selectedFacultyId}
          onChangeFacultyId={onChangeFacultyId}
          customPhone={customFacultyPhone}
          onChangeCustomPhone={onChangeCustomFacultyPhone}
          onOpenManage={onOpenManageFaculty}
          autoSendWhatsApp={autoSendWhatsApp}
          onToggleAutoSend={onToggleAutoSendWhatsApp}
        />
      </div>

      {/* Quick Session Controls */}
      <div className="session-quick-stats">
        <button
          type="button"
          onClick={() => onMarkAll("present")}
          className="btn btn-sm btn-success"
          title="Mark all students in this section as present (untick all)"
          id="markAllPresentBtn"
        >
          ✓ All Present
        </button>
        <button
          type="button"
          onClick={() => onMarkAll("absent")}
          className="btn btn-sm btn-danger"
          title="Mark all students in this section as absent (tick all)"
          id="markAllAbsentBtn"
        >
          ✕ All Absent
        </button>
        <button
          type="button"
          onClick={onInvert}
          className="btn btn-sm btn-secondary"
          title="Invert selection"
          id="invertSelectionBtn"
        >
          🔄 Invert
        </button>
        <button
          type="button"
          onClick={onClearAll}
          className="btn btn-sm btn-secondary"
          title="Reset to default (all present)"
          id="resetSnapshotBtn"
        >
          ↺ Reset
        </button>
      </div>
    </section>
  );
}
