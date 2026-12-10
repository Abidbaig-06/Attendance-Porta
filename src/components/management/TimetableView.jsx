import React, { useState, useMemo, useRef, useEffect } from "react";
import ConfirmDialog from "../ConfirmDialog";
import {
  VALID_DAYS,
  formatTimeRange,
  getSubjectColor,
  parseSpreadsheetFile,
  detectTimetableColumnMapping,
  validateTimetableImportRows,
  detectAndParseGridTimetable,
  downloadTimetableImportTemplate,
  timeToMinutes
} from "../../utils/excel";
import {
  createTimetableEntry,
  updateTimetableEntry,
  deleteTimetableEntry,
  clearAllTimetable,
  importTimetableBulk
} from "../../services/api";

const EMPTY_FORM = {
  day: "Monday",
  startTime: "09:00",
  endTime: "10:00",
  subject: "",
  section: "",
  classroom: "",
  faculty: "",
  facultyPhone: "",
  color: "#2563eb"
};

export default function TimetableView({
  timetable,
  availableSections,
  onTimetableUpdated,
  onTakeAttendanceForSession,
  uploadPresetSection,
  onConsumeUploadPreset,
  onShowToast
}) {
  const [sectionFilter, setSectionFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("grid"); // 'grid' | 'table'

  // Add/Edit Dialog State
  const formDialogRef = useRef(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Delete / Clear Confirmation State
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showSessionSelectorInEdit, setShowSessionSelectorInEdit] = useState(false);

  // Excel Upload Panel State ("Add New Timetable")
  const [showImportPanel, setShowImportPanel] = useState(false);
  const fileInputRef = useRef(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [importError, setImportError] = useState("");
  const [parsedWorkbook, setParsedWorkbook] = useState(null);
  const [selectedSheet, setSelectedSheet] = useState("");
  const [importMapping, setImportMapping] = useState({});
  const [importDefaultSection, setImportDefaultSection] = useState("");
  const [customTargetSection, setCustomTargetSection] = useState("");
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    const dialog = formDialogRef.current;
    if (!dialog) return;
    if (isFormOpen && !dialog.open) dialog.showModal();
    else if (!isFormOpen && dialog.open) dialog.close();
  }, [isFormOpen]);

  useEffect(() => {
    if (uploadPresetSection) {
      setParsedWorkbook(null);
      setSelectedSheet("");
      setImportMapping({});
      setCustomTargetSection("");
      setImportError("");
      setShowImportPanel(true);
      setImportDefaultSection(uploadPresetSection);
      setSectionFilter(uploadPresetSection);
      if (onConsumeUploadPreset) onConsumeUploadPreset();
    }
  }, [uploadPresetSection]);

  const allSections = useMemo(() => {
    const set = new Set(availableSections || []);
    timetable.forEach((e) => {
      if (e.section) set.add(e.section);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [availableSections, timetable]);

  const knownSubjects = useMemo(() => {
    const set = new Set();
    timetable.forEach((e) => {
      if (e.subject) set.add(e.subject);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [timetable]);

  const filteredEntries = useMemo(() => {
    return timetable
      .filter((entry) => {
        if (
          sectionFilter !== "all" &&
          String(entry.section || "").toLowerCase() !== sectionFilter.toLowerCase()
        ) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const match =
            (entry.subject && entry.subject.toLowerCase().includes(q)) ||
            (entry.section && entry.section.toLowerCase().includes(q)) ||
            (entry.classroom && entry.classroom.toLowerCase().includes(q)) ||
            (entry.faculty && entry.faculty.toLowerCase().includes(q)) ||
            (entry.day && entry.day.toLowerCase().includes(q));
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dayDiff = VALID_DAYS.indexOf(a.day) - VALID_DAYS.indexOf(b.day);
        if (dayDiff !== 0) return dayDiff;
        return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
      });
  }, [timetable, sectionFilter, searchQuery]);

  const entriesByDay = useMemo(() => {
    const map = {};
    VALID_DAYS.forEach((d) => {
      map[d] = filteredEntries.filter((e) => e.day === d);
    });
    return map;
  }, [filteredEntries]);

  const openAddModal = (presetDay = "Monday") => {
    setEditingEntry(null);
    setShowSessionSelectorInEdit(false);
    setFormData({
      ...EMPTY_FORM,
      day: presetDay,
      section: sectionFilter !== "all" ? sectionFilter : allSections[0] || "CSE-A"
    });
    setFormError("");
    setIsFormOpen(true);
  };

  const populateFormFromEntry = (entry) => {
    setEditingEntry(entry);
    setFormData({
      day: entry.day || "Monday",
      startTime: entry.startTime || "09:00",
      endTime: entry.endTime || "10:00",
      subject: entry.subject || "",
      section: entry.section || "",
      classroom: entry.classroom || "",
      faculty: entry.faculty || "",
      facultyPhone: entry.facultyPhone || "",
      color: entry.color || getSubjectColor(entry.subject)
    });
  };

  const openEditModal = (entry, withPicker = false) => {
    setShowSessionSelectorInEdit(withPicker);
    populateFormFromEntry(entry);
    setFormError("");
    setIsFormOpen(true);
  };

  const openEditTimetableFromHeader = () => {
    const source = filteredEntries.length > 0 ? filteredEntries : timetable;
    if (source.length === 0) {
      onShowToast("No timetable sessions available to edit.", "warning");
      return;
    }
    openEditModal(source[0], true);
  };

  const handleSaveEntry = async (e) => {
    e.preventDefault();
    setFormError("");

    if (!formData.subject.trim() || !formData.section.trim() || !formData.classroom.trim()) {
      setFormError("Subject, Section, and Classroom are required.");
      return;
    }
    if (!formData.startTime || !formData.endTime) {
      setFormError("Start time and End time are required.");
      return;
    }
    if (timeToMinutes(formData.startTime) >= timeToMinutes(formData.endTime)) {
      setFormError("End time must be later than Start time.");
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        ...formData,
        subject: formData.subject.trim(),
        section: formData.section.trim(),
        classroom: formData.classroom.trim(),
        faculty: formData.faculty.trim(),
        facultyPhone: formData.facultyPhone.trim(),
        color: formData.color || getSubjectColor(formData.subject)
      };

      if (editingEntry) {
        await updateTimetableEntry(editingEntry.id, payload);
        onShowToast(`Updated ${payload.subject} (${payload.day} ${payload.startTime}–${payload.endTime})`, "success");
      } else {
        await createTimetableEntry(payload);
        onShowToast(`Added ${payload.subject} (${payload.day} ${payload.startTime}–${payload.endTime})`, "success");
      }

      await onTimetableUpdated();
      setIsFormOpen(false);
    } catch (err) {
      setFormError(err.message || "Could not save timetable entry.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteTimetableEntry(deleteTarget.id);
      await onTimetableUpdated();
      onShowToast(
        `Deleted ${deleteTarget.subject} (${deleteTarget.day} ${deleteTarget.startTime}–${deleteTarget.endTime})`,
        "info"
      );
      setDeleteTarget(null);
    } catch (err) {
      onShowToast(err.message || "Failed to delete timetable entry", "danger");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmClearAll = async () => {
    if (timetable.length === 0) return;
    setIsDeleting(true);
    try {
      const res = await clearAllTimetable(timetable.map((e) => e.id));
      await onTimetableUpdated();
      onShowToast(res.message || "Cleared all timetable sessions.", "info");
      setConfirmClearAll(false);
    } catch (err) {
      onShowToast(err.message || "Failed to clear timetable", "danger");
    } finally {
      setIsDeleting(false);
    }
  };

  // --- Timetable Excel Upload Handlers ---
  const resetImportState = () => {
    setParsedWorkbook(null);
    setSelectedSheet("");
    setImportMapping({});
    setImportDefaultSection("");
    setCustomTargetSection("");
    setImportError("");
  };

  const resolvedUploadSection =
    importDefaultSection === "__custom__"
      ? customTargetSection.trim()
      : importDefaultSection.trim();

  const handleSpreadsheetFile = async (file) => {
    if (!file) return;
    setIsParsingFile(true);
    setImportError("");
    try {
      const parsed = await parseSpreadsheetFile(file);
      const firstSheet = parsed.sheetNames[0];
      const sheetObj = parsed.sheets[firstSheet];
      const gridCheck = detectAndParseGridTimetable(sheetObj);

      setParsedWorkbook(parsed);
      setSelectedSheet(firstSheet);
      setCustomTargetSection("");

      // Keep preset section if already chosen (e.g. via "Upload your timetable" in Sections);
      // otherwise pre-select only if an existing section matches.
      if (!importDefaultSection) {
        const matchedExisting = gridCheck.isGrid && gridCheck.detectedSection
          ? allSections.find(
              (s) => s.toLowerCase() === gridCheck.detectedSection.toLowerCase()
            )
          : null;
        setImportDefaultSection(
          matchedExisting || (sectionFilter !== "all" ? sectionFilter : "")
        );
      }

      if (gridCheck.isGrid) {
        onShowToast(
          `Auto-detected Weekly Grid Timetable (${gridCheck.validRows.length} sessions)! Select the section below to save.`,
          "success"
        );
      } else {
        setImportMapping(detectTimetableColumnMapping(sheetObj.headers));
        onShowToast(`Parsed "${parsed.fileName}" (${sheetObj.rows.length} rows)`, "info");
      }
    } catch (err) {
      setParsedWorkbook(null);
      setImportError(err.message || "Failed to read spreadsheet.");
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleSheetChange = (sheetName) => {
    setSelectedSheet(sheetName);
    if (parsedWorkbook?.sheets[sheetName]) {
      const sheetObj = parsedWorkbook.sheets[sheetName];
      const gridCheck = detectAndParseGridTimetable(sheetObj);
      if (!gridCheck.isGrid) {
        setImportMapping(detectTimetableColumnMapping(sheetObj.headers));
      }
    }
  };

  const importPreview = useMemo(() => {
    if (!parsedWorkbook || !selectedSheet || !parsedWorkbook.sheets[selectedSheet]) {
      return { isGrid: false, evaluated: [], validRows: [], invalidRows: [] };
    }
    const sheetObj = parsedWorkbook.sheets[selectedSheet];
    const gridResult = detectAndParseGridTimetable(
      sheetObj,
      resolvedUploadSection || "Pending Section"
    );
    if (gridResult.isGrid) {
      return gridResult;
    }
    return {
      isGrid: false,
      ...validateTimetableImportRows({
        rows: sheetObj.rows,
        mapping: importMapping,
        defaultSection: resolvedUploadSection
      })
    };
  }, [parsedWorkbook, selectedSheet, importMapping, resolvedUploadSection]);

  const handleConfirmImport = async () => {
    setImportError("");
    if (!resolvedUploadSection) {
      setImportError("Please select which section this timetable belongs to.");
      return;
    }
    if (importPreview.validRows.length === 0) {
      setImportError("No valid timetable rows to import. Check column mapping and fix errors.");
      return;
    }

    setIsImporting(true);
    try {
      const res = await importTimetableBulk({
        mode: "replace",
        targetSection: resolvedUploadSection,
        entries: importPreview.validRows.map((r) => ({
          day: r.day,
          startTime: r.startTime,
          endTime: r.endTime,
          subject: r.subject,
          section: resolvedUploadSection,
          classroom: r.classroom,
          faculty: r.faculty,
          facultyPhone: r.facultyPhone,
          color: r.color
        }))
      });
      setSectionFilter(resolvedUploadSection);
      await onTimetableUpdated(resolvedUploadSection);
      onShowToast(
        res.message ||
        `Saved ${importPreview.validRows.length} session(s) for Section "${resolvedUploadSection}"!`,
        "success"
      );
      resetImportState();
      setShowImportPanel(false);
    } catch (err) {
      setImportError(err.message || "Timetable import failed.");
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <section className="management-section" aria-label="Timetable Management">
      {/* Header & Actions */}
      <div className="mgmt-hero-card">
        <div className="mgmt-hero-left">
          <span className="mgmt-eyebrow">Weekly Schedule Builder</span>
          <h2 className="mgmt-title">Timetable Management</h2>
          <p className="mgmt-subtitle">
            {timetable.length} scheduled session{timetable.length === 1 ? "" : "s"} &bull; Upload
            a new timetable Excel sheet, edit sessions, or clear your timetable.
          </p>
        </div>

        <div className="mgmt-hero-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowImportPanel((v) => !v)}
          >
            {showImportPanel ? "✕ Close Timetable Upload" : "📤 Add New Timetable"}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={openEditTimetableFromHeader}
            disabled={timetable.length === 0}
          >
            ✏️ Edit Timetable
          </button>
          <button
            type="button"
            className="btn btn-danger-outline btn-sm"
            onClick={() => setConfirmClearAll(true)}
            disabled={timetable.length === 0}
          >
            🗑️ Clear Timetable
          </button>
        </div>
      </div>

      {/* Timetable Excel / CSV Upload Panel */}
      {showImportPanel && (
        <div className="import-studio-card">
          <div className="import-studio-header">
            <div>
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>
                📤 Upload New Timetable Excel Sheet
              </h3>
              <p className="text-sm text-muted" style={{ margin: "4px 0 0 0" }}>
                Upload <code>.xlsx</code>, <code>.xls</code>, or <code>.csv</code> with Day, Time
                (e.g. 09:00-10:00), Subject, Section, and Room. Confirming will replace the current
                timetable with this sheet.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={downloadTimetableImportTemplate}
            >
              📥 Sample Template (.xlsx)
            </button>
          </div>

          <div
            className={`dropzone-box ${isDragOver ? "dropzone-active" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              handleSpreadsheetFile(e.dataTransfer.files?.[0]);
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
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              style={{ display: "none" }}
              onChange={(e) => {
                handleSpreadsheetFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <div className="dropzone-icon">{isParsingFile ? "⏳" : "📅"}</div>
            <div className="dropzone-title">
              {isParsingFile
                ? "Reading and parsing timetable spreadsheet..."
                : parsedWorkbook
                  ? `Uploaded: ${parsedWorkbook.fileName} (Click or drop another file to replace)`
                  : "Drag & drop your Timetable Excel/CSV file here, or click to browse"}
            </div>
            <div className="dropzone-sub">
              Automatically supports both Weekly Grid timetables (with merged cells &amp; rooms)
              and flat table Excel/CSV files.
            </div>
          </div>

          {importError && (
            <div className="alert-banner alert-danger" role="alert">
              {importError}
            </div>
          )}

          {parsedWorkbook && selectedSheet && (
            <div className="import-config-area">
              {importPreview.isGrid ? (
                <div className="mapping-grid" style={{ alignItems: "end" }}>
                  {parsedWorkbook.sheetNames.length > 1 && (
                    <div className="form-field">
                      <label htmlFor="tt-imp-sheet-grid">Worksheet</label>
                      <select
                        id="tt-imp-sheet-grid"
                        className="input-control input-sm"
                        value={selectedSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                      >
                        {parsedWorkbook.sheetNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="form-field" style={{ gridColumn: "1 / -1" }}>
                    <div className="alert-banner alert-info" style={{ margin: 0 }}>
                      ✨ <strong>Weekly Grid Timetable Auto-Detected!</strong> Found{" "}
                      <strong>{importPreview.validRows.length}</strong> class sessions across{" "}
                      <strong>{importPreview.timeSlotsCount}</strong> time slots. Choose the
                      section below before saving.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mapping-grid">
                  {parsedWorkbook.sheetNames.length > 1 && (
                    <div className="form-field">
                      <label htmlFor="tt-imp-sheet">Worksheet</label>
                      <select
                        id="tt-imp-sheet"
                        className="input-control input-sm"
                        value={selectedSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                      >
                        {parsedWorkbook.sheetNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="form-field">
                    <label>Day Column *</label>
                    <select
                      className="input-control input-sm"
                      value={importMapping.dayCol ?? -1}
                      onChange={(e) =>
                        setImportMapping({ ...importMapping, dayCol: Number(e.target.value) })
                      }
                    >
                      <option value={-1}>-- Select Column --</option>
                      {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                        <option key={i} value={i}>{h}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label>Time Range Column</label>
                    <select
                      className="input-control input-sm"
                      value={importMapping.timeCol ?? -1}
                      onChange={(e) =>
                        setImportMapping({ ...importMapping, timeCol: Number(e.target.value) })
                      }
                    >
                      <option value={-1}>-- Or Use Start/End --</option>
                      {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                        <option key={i} value={i}>{h}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label>Start Time Column</label>
                    <select
                      className="input-control input-sm"
                      value={importMapping.startTimeCol ?? -1}
                      onChange={(e) =>
                        setImportMapping({ ...importMapping, startTimeCol: Number(e.target.value) })
                      }
                    >
                      <option value={-1}>-- From Time Range --</option>
                      {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                        <option key={i} value={i}>{h}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label>End Time Column</label>
                    <select
                      className="input-control input-sm"
                      value={importMapping.endTimeCol ?? -1}
                      onChange={(e) =>
                        setImportMapping({ ...importMapping, endTimeCol: Number(e.target.value) })
                      }
                    >
                      <option value={-1}>-- From Time Range --</option>
                      {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                        <option key={i} value={i}>{h}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label>Subject Column *</label>
                    <select
                      className="input-control input-sm"
                      value={importMapping.subjectCol ?? -1}
                      onChange={(e) =>
                        setImportMapping({ ...importMapping, subjectCol: Number(e.target.value) })
                      }
                    >
                      <option value={-1}>-- Select Column --</option>
                      {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                        <option key={i} value={i}>{h}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label>Section Column</label>
                    <select
                      className="input-control input-sm"
                      value={importMapping.sectionCol ?? -1}
                      onChange={(e) =>
                        setImportMapping({ ...importMapping, sectionCol: Number(e.target.value) })
                      }
                    >
                      <option value={-1}>-- Use Default Section --</option>
                      {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                        <option key={i} value={i}>{h}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label>Room Column *</label>
                    <select
                      className="input-control input-sm"
                      value={importMapping.roomCol ?? -1}
                      onChange={(e) =>
                        setImportMapping({ ...importMapping, roomCol: Number(e.target.value) })
                      }
                    >
                      <option value={-1}>-- Select Column --</option>
                      {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                        <option key={i} value={i}>{h}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label>Default Section (Fallback)</label>
                    <input
                      type="text"
                      className="input-control input-sm"
                      placeholder="e.g. CSE-A"
                      value={importDefaultSection}
                      onChange={(e) => setImportDefaultSection(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="preview-summary-bar">
                <span className="badge-pill badge-neutral">
                  Total Rows: {importPreview.evaluated.length}
                </span>
                <span className="badge-pill badge-success">
                  Valid: {importPreview.validRows.length}
                </span>
                <span className="badge-pill badge-danger">
                  Invalid: {importPreview.invalidRows.length}
                </span>
              </div>

              <div className="table-responsive" style={{ maxHeight: "260px" }}>
                <table className="roster-table">
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Day</th>
                      <th>Time</th>
                      <th>Subject</th>
                      <th>Section</th>
                      <th>Room</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importPreview.evaluated.map((row) => (
                      <tr
                        key={row.excelRow}
                        className={row.errors.length > 0 ? "row-absent" : ""}
                      >
                        <td>{row.excelRow}</td>
                        <td>{row.day || "—"}</td>
                        <td className="font-mono">
                          {row.startTime && row.endTime
                            ? `${row.startTime}–${row.endTime}`
                            : "—"}
                        </td>
                        <td>{row.subject || "—"}</td>
                        <td>{resolvedUploadSection || row.section || "—"}</td>
                        <td>{row.classroom || "—"}</td>
                        <td>
                          {row.errors.length === 0 ? (
                            <span className="status-badge badge-present">✓ Valid</span>
                          ) : (
                            <span className="status-badge badge-absent">
                              ✕ {row.errors.join("; ")}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Target Section Question at the Bottom */}
              <div className="target-section-prompt-box">
                <div className="target-section-prompt-left">
                  <label htmlFor="tt-upload-section-select" className="target-section-question">
                    🏫 For which section? *
                  </label>
                  <span className="text-xs text-muted">
                    {resolvedUploadSection
                      ? `This timetable will be saved & selected for Section "${resolvedUploadSection}" (other sections stay untouched).`
                      : "Select the section you are uploading this timetable for."}
                  </span>
                </div>

                <div className="target-section-prompt-controls">
                  <select
                    id="tt-upload-section-select"
                    className="input-control input-sm"
                    value={importDefaultSection}
                    onChange={(e) => setImportDefaultSection(e.target.value)}
                  >
                    <option value="">-- Select Section --</option>
                    {allSections.map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                    <option value="__custom__">✏️ Enter new section number...</option>
                  </select>

                  {importDefaultSection === "__custom__" && (
                    <input
                      type="text"
                      className="input-control input-sm"
                      placeholder="Enter section (e.g. 2)"
                      value={customTargetSection}
                      onChange={(e) => setCustomTargetSection(e.target.value)}
                      autoFocus
                    />
                  )}
                </div>
              </div>

              <div className="import-footer-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    resetImportState();
                    setShowImportPanel(false);
                  }}
                  disabled={isImporting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleConfirmImport}
                  disabled={
                    isImporting ||
                    !resolvedUploadSection ||
                    importPreview.validRows.length === 0
                  }
                >
                  {isImporting
                    ? "Saving Timetable..."
                    : resolvedUploadSection
                      ? `Confirm & Save for Section ${resolvedUploadSection} (${importPreview.validRows.length})`
                      : "Select Section to Save"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filters & View Switcher */}
      <div className="toolbar-section">
        <div className="search-wrapper">
          <span className="search-icon" aria-hidden="true">🔍</span>
          <input
            type="text"
            className="search-input"
            placeholder="Search subject, section, room, or faculty..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search timetable entries"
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
          <label htmlFor="ttSectionFilter" className="control-label" style={{ fontSize: "0.75rem" }}>
            SECTION:
          </label>
          <select
            id="ttSectionFilter"
            className="input-control input-sm"
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
          >
            <option value="all">All Sections ({timetable.length})</option>
            {allSections.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>

          <div className="view-mode-buttons" role="radiogroup" aria-label="Timetable View Mode">
            <button
              type="button"
              className={`view-btn ${viewMode === "grid" ? "active" : ""}`}
              onClick={() => setViewMode("grid")}
            >
              🗓️ Weekly Grid
            </button>
            <button
              type="button"
              className={`view-btn ${viewMode === "table" ? "active" : ""}`}
              onClick={() => setViewMode("table")}
            >
              📋 Schedule Table
            </button>
          </div>
        </div>
      </div>

      {/* Weekly Grid (Monday - Saturday) */}
      {viewMode === "grid" ? (
        <div className="weekly-grid-board">
          {VALID_DAYS.map((day) => {
            const dayClasses = entriesByDay[day] || [];
            return (
              <div key={day} className="weekly-day-column">
                <div className="weekly-day-header">
                  <div>
                    <h3 className="weekly-day-title">{day}</h3>
                    <span className="weekly-day-count">
                      {dayClasses.length} {dayClasses.length === 1 ? "class" : "classes"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-icon-mini"
                    onClick={() => openAddModal(day)}
                    title={`Add class on ${day}`}
                    aria-label={`Add class on ${day}`}
                  >
                    +
                  </button>
                </div>

                <div className="weekly-day-list">
                  {dayClasses.length === 0 ? (
                    <div className="weekly-empty-slot">
                      <span>No classes scheduled</span>
                      <button
                        type="button"
                        className="btn-link-subtle"
                        onClick={() => openAddModal(day)}
                      >
                        + Add session
                      </button>
                    </div>
                  ) : (
                    dayClasses.map((entry) => {
                      const accent = getSubjectColor(entry.subject, entry.color);
                      return (
                        <article
                          key={entry.id}
                          className="tt-session-card"
                          style={{ "--subject-accent": accent }}
                        >
                          <div className="tt-card-top">
                            <span className="tt-time-badge">
                              🕒 {formatTimeRange(entry.startTime, entry.endTime)}
                            </span>
                            <span className="tt-section-badge">{entry.section}</span>
                          </div>

                          <div className="tt-card-subject">{entry.subject}</div>

                          <div className="tt-card-meta">
                            <span>🏫 Room {entry.classroom}</span>
                            {entry.faculty && <span>👤 {entry.faculty}</span>}
                          </div>

                          <div className="tt-card-actions">
                            <button
                              type="button"
                              className="btn btn-xs btn-primary"
                              onClick={() => onTakeAttendanceForSession(entry)}
                              title={`Load ${entry.section} students and take attendance for ${entry.subject}`}
                            >
                              ✓ Take Attendance
                            </button>
                            <div className="tt-card-icon-btns">
                              <button
                                type="button"
                                className="btn btn-xs btn-secondary"
                                onClick={() => openEditModal(entry)}
                                title="Edit session"
                                aria-label={`Edit ${entry.subject}`}
                              >
                                ✏️
                              </button>
                              <button
                                type="button"
                                className="btn btn-xs btn-danger-outline"
                                onClick={() => setDeleteTarget(entry)}
                                title="Delete session"
                                aria-label={`Delete ${entry.subject}`}
                              >
                                🗑️
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Schedule Table View */
        <div
          className="table-responsive"
          role="region"
          tabIndex={0}
          aria-labelledby="timetable-table-caption"
        >
          <table className="roster-table">
            <caption id="timetable-table-caption" className="sr-only">
              Weekly Class Timetable
            </caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Time</th>
                <th scope="col">Subject</th>
                <th scope="col">Section</th>
                <th scope="col">Room</th>
                <th scope="col">Faculty</th>
                <th scope="col" style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="empty-state" style={{ padding: "2.5rem" }}>
                    No timetable entries match the current filter.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => {
                  const accent = getSubjectColor(entry.subject, entry.color);
                  return (
                    <tr key={entry.id}>
                      <td style={{ fontWeight: 700 }}>{entry.day}</td>
                      <td className="font-mono">
                        {formatTimeRange(entry.startTime, entry.endTime)}
                      </td>
                      <td>
                        <span
                          className="subject-color-dot"
                          style={{ backgroundColor: accent }}
                          aria-hidden="true"
                        />
                        <strong>{entry.subject}</strong>
                      </td>
                      <td>
                        <span className="tt-section-badge">{entry.section}</span>
                      </td>
                      <td className="font-mono">{entry.classroom}</td>
                      <td>{entry.faculty || <span className="text-muted">—</span>}</td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <button
                          type="button"
                          className="btn btn-xs btn-primary"
                          onClick={() => onTakeAttendanceForSession(entry)}
                          style={{ marginRight: "6px" }}
                        >
                          ✓ Attendance
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-secondary"
                          onClick={() => openEditModal(entry)}
                          style={{ marginRight: "6px" }}
                        >
                          ✏️ Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-danger-outline"
                          onClick={() => setDeleteTarget(entry)}
                        >
                          🗑️
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Timetable Entry Native Dialog */}
      <dialog
        ref={formDialogRef}
        className="native-dialog modal-md"
        aria-labelledby="tt-form-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!isSaving) setIsFormOpen(false);
        }}
      >
        <form onSubmit={handleSaveEntry} className="native-dialog-card">
          <div className="modal-header">
            <div className="modal-title-group">
              <span className="modal-icon" aria-hidden="true">📅</span>
              <h2 id="tt-form-title" className="modal-title" style={{ margin: 0 }}>
                {editingEntry ? "Edit Timetable Session" : "Add Timetable Session"}
              </h2>
            </div>
            <button
              type="button"
              className="modal-close-btn"
              onClick={() => setIsFormOpen(false)}
              aria-label="Close modal"
            >
              &times;
            </button>
          </div>

          <div className="modal-body form-grid">
            {formError && (
              <div className="alert-banner alert-danger" role="alert">
                {formError}
              </div>
            )}

            {showSessionSelectorInEdit && editingEntry && (
              <div className="form-field">
                <label htmlFor="tt-edit-picker">Select Timetable Session to Edit</label>
                <select
                  id="tt-edit-picker"
                  className="input-control"
                  value={editingEntry.id}
                  onChange={(e) => {
                    const selected = timetable.find((item) => String(item.id) === String(e.target.value));
                    if (selected) {
                      populateFormFromEntry(selected);
                      setFormError("");
                    }
                  }}
                >
                  {timetable.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.day} &bull; {formatTimeRange(item.startTime, item.endTime)} &bull; {item.subject} ({item.section})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="form-row-2">
              <div className="form-field">
                <label htmlFor="tt-day">Day *</label>
                <select
                  id="tt-day"
                  className="input-control"
                  value={formData.day}
                  onChange={(e) => setFormData({ ...formData, day: e.target.value })}
                  required
                >
                  {VALID_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="tt-section">Section *</label>
                <input
                  id="tt-section"
                  type="text"
                  list="tt-section-suggestions"
                  className="input-control"
                  placeholder="e.g. CSE-A or CSE - Sec 1"
                  value={formData.section}
                  onChange={(e) => setFormData({ ...formData, section: e.target.value })}
                  required
                />
                <datalist id="tt-section-suggestions">
                  {allSections.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label htmlFor="tt-start">Start Time *</label>
                <input
                  id="tt-start"
                  type="time"
                  className="input-control"
                  value={formData.startTime}
                  onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="tt-end">End Time *</label>
                <input
                  id="tt-end"
                  type="time"
                  className="input-control"
                  value={formData.endTime}
                  onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="tt-subject">Subject *</label>
              <input
                id="tt-subject"
                type="text"
                list="tt-subject-suggestions"
                className="input-control"
                placeholder="e.g. Computer Networks"
                value={formData.subject}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    subject: e.target.value,
                    color: getSubjectColor(e.target.value)
                  })
                }
                autoFocus
                required
              />
              <datalist id="tt-subject-suggestions">
                {knownSubjects.map((sub) => (
                  <option key={sub} value={sub} />
                ))}
              </datalist>
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label htmlFor="tt-room">Classroom / Room *</label>
                <input
                  id="tt-room"
                  type="text"
                  className="input-control"
                  placeholder="e.g. 301 or N-407"
                  value={formData.classroom}
                  onChange={(e) => setFormData({ ...formData, classroom: e.target.value })}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="tt-color">Session Color Tag</label>
                <div className="color-picker-row">
                  <input
                    id="tt-color"
                    type="color"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                    className="color-swatch-input"
                  />
                  <span className="font-mono text-sm text-muted">{formData.color}</span>
                </div>
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label htmlFor="tt-faculty">Faculty Name (Optional)</label>
                <input
                  id="tt-faculty"
                  type="text"
                  className="input-control"
                  placeholder="e.g. Dr. J. Vijitha Ananthi"
                  value={formData.faculty}
                  onChange={(e) => setFormData({ ...formData, faculty: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label htmlFor="tt-phone">Faculty WhatsApp (Optional)</label>
                <input
                  id="tt-phone"
                  type="tel"
                  className="input-control"
                  placeholder="e.g. 9876543210"
                  value={formData.facultyPhone}
                  onChange={(e) => setFormData({ ...formData, facultyPhone: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="modal-footer" style={{ justifyContent: "flex-end", gap: "0.75rem" }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setIsFormOpen(false)}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={isSaving}>
              {isSaving ? "Saving..." : editingEntry ? "Save Changes" : "Add Session"}
            </button>
          </div>
        </form>
      </dialog>

      {/* Confirm Delete Timetable Entry */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Timetable Session"
        message={
          deleteTarget
            ? `Are you sure you want to remove "${deleteTarget.subject}" (${deleteTarget.section}) on ${deleteTarget.day} at ${formatTimeRange(deleteTarget.startTime, deleteTarget.endTime)}?`
            : ""
        }
        details="Existing attendance history records will remain completely preserved."
        confirmLabel="Delete Session"
        confirmVariant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Confirm Clear All Timetable Entries */}
      <ConfirmDialog
        isOpen={confirmClearAll}
        title="Clear Entire Timetable"
        message={`Are you sure you want to remove all ${timetable.length} scheduled session(s) from the timetable?`}
        details="This clears your current weekly schedule so you can build a fresh timetable. Existing attendance history records will remain preserved."
        confirmLabel="Clear Timetable"
        confirmVariant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmClearAll}
        onCancel={() => setConfirmClearAll(false)}
      />
    </section>
  );
}
