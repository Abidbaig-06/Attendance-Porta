import React, { useMemo } from "react";
import FacultyWhatsAppSelect from "./FacultyWhatsAppSelect";
import { getDayNameFromDate } from "../data/timetable";
import { formatTimeRange } from "../utils/excel";

export default function SessionBar({
  date,
  onChangeDate,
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
  historySubjects = [],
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

  const periodOptions = useMemo(
    () =>
      Array.from({ length: 8 }, (_, idx) => ({
        value: String(idx + 1),
        label: `Period ${idx + 1}`
      })),
    []
  );

  const selectedPeriodValue = useMemo(() => {
    const cleanNum = String(period || "1").split(/[^0-9]/)[0] || "1";
    return periodOptions.some((o) => o.value === cleanNum) ? cleanNum : "1";
  }, [periodOptions, period]);

  const uniqueSubjects = useMemo(() => {
    const set = new Set();
    if (subject) set.add(subject);
    historySubjects.forEach((s) => {
      if (s) set.add(s);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [historySubjects, subject]);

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
              onSelectPeriod({
                periodNumber: e.target.value
              });
            }}
          >
            {periodOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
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
