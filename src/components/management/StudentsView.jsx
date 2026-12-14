import React, { useState, useMemo, useRef, useEffect } from "react";
import ConfirmDialog from "../ConfirmDialog";
import {
  parseSpreadsheetFile,
  detectStudentColumnMapping,
  validateStudentImportRows,
  downloadStudentImportTemplate,
  compareRollNumbers,
  compareSectionNames
} from "../../utils/excel";
import {
  createStudent,
  updateStudent,
  deleteStudent,
  clearAllStudents,
  bulkDeleteStudents,
  bulkUpdateStudentSection,
  importStudentsBulk
} from "../../services/api";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export default function StudentsView({
  students,
  timetableSections,
  onStudentsUpdated,
  uploadPresetSection,
  onConsumeUploadPreset,
  onShowToast
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sectionFilter, setSectionFilter] = useState("all");
  const [sortConfig, setSortConfig] = useState({ key: "roll", direction: "ascending" });
  const [selectedRolls, setSelectedRolls] = useState(new Set());
  const [bulkTargetSection, setBulkTargetSection] = useState("");

  // Add / Edit Student Dialog
  const formDialogRef = useRef(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [studentForm, setStudentForm] = useState({ roll: "", name: "", section: "" });
  const [formError, setFormError] = useState("");
  const [isSavingStudent, setIsSavingStudent] = useState(false);

  // Confirm Dialogs (Delete single, Bulk delete, Replace import)
  const [confirmState, setConfirmState] = useState(null);
  const [isConfirmLoading, setIsConfirmLoading] = useState(false);

  // Excel Import Studio State
  const [showImportPanel, setShowImportPanel] = useState(false);
  const fileInputRef = useRef(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [importError, setImportError] = useState("");
  const [parsedWorkbook, setParsedWorkbook] = useState(null);
  const [selectedSheet, setSelectedSheet] = useState("");
  const [columnMapping, setColumnMapping] = useState({ rollCol: -1, nameCol: -1, sectionCol: -1 });
  const [defaultSection, setDefaultSection] = useState("");
  const [scopedTargetSection, setScopedTargetSection] = useState("");
  const [previewFilter, setPreviewFilter] = useState("all"); // 'all' | 'valid' | 'errors'
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    if (uploadPresetSection) {
      setParsedWorkbook(null);
      setSelectedSheet("");
      setColumnMapping({ rollCol: -1, nameCol: -1, sectionCol: -1 });
      setImportError("");
      setPreviewFilter("all");
      setShowImportPanel(true);
      setDefaultSection(uploadPresetSection);
      setScopedTargetSection(uploadPresetSection);
      setSectionFilter(uploadPresetSection);
      if (onConsumeUploadPreset) onConsumeUploadPreset();
    }
  }, [uploadPresetSection]);

  useEffect(() => {
    const dialog = formDialogRef.current;
    if (!dialog) return;
    if (isFormOpen && !dialog.open) dialog.showModal();
    else if (!isFormOpen && dialog.open) dialog.close();
  }, [isFormOpen]);

  const allSections = useMemo(() => {
    const set = new Set(timetableSections || []);
    students.forEach((s) => {
      if (s.section) set.add(s.section);
    });
    return Array.from(set).sort(compareSectionNames);
  }, [students, timetableSections]);

  const sectionCounts = useMemo(() => {
    const counts = {};
    students.forEach((s) => {
      const sec = s.section || "Unassigned";
      counts[sec] = (counts[sec] || 0) + 1;
    });
    return counts;
  }, [students]);

  const filteredStudents = useMemo(() => {
    const filtered = students.filter((s) => {
      if (
        sectionFilter !== "all" &&
        String(s.section || "").toLowerCase() !== sectionFilter.toLowerCase()
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchRoll = s.roll && s.roll.toLowerCase().includes(q);
        const matchName = s.name && s.name.toLowerCase().includes(q);
        const matchSec = s.section && s.section.toLowerCase().includes(q);
        if (!matchRoll && !matchName && !matchSec) return false;
      }
      return true;
    });

    const factor = sortConfig.direction === "ascending" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortConfig.key === "roll") {
        return factor * compareRollNumbers(a.roll, b.roll);
      }
      const valA = String(a[sortConfig.key] || "");
      const valB = String(b[sortConfig.key] || "");
      return factor * collator.compare(valA, valB);
    });
  }, [students, sectionFilter, searchQuery, sortConfig]);

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction:
        prev.key === key && prev.direction === "ascending" ? "descending" : "ascending"
    }));
  };

  // Selection helpers
  const allFilteredSelected =
    filteredStudents.length > 0 &&
    filteredStudents.every((s) => selectedRolls.has(s.roll));

  const toggleSelectAllFiltered = () => {
    setSelectedRolls((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredStudents.forEach((s) => next.delete(s.roll));
      } else {
        filteredStudents.forEach((s) => next.add(s.roll));
      }
      return next;
    });
  };

  const toggleSelectRow = (roll) => {
    setSelectedRolls((prev) => {
      const next = new Set(prev);
      if (next.has(roll)) next.delete(roll);
      else next.add(roll);
      return next;
    });
  };

  // Add / Edit Student handlers
  const openAddModal = () => {
    setEditingStudent(null);
    setStudentForm({
      roll: "",
      name: "",
      section: sectionFilter !== "all" ? sectionFilter : allSections[0] || "CSE-A"
    });
    setFormError("");
    setIsFormOpen(true);
  };

  const openEditModal = (student) => {
    setEditingStudent(student);
    setStudentForm({
      roll: student.roll || "",
      name: student.name || "",
      section: student.section || ""
    });
    setFormError("");
    setIsFormOpen(true);
  };

  const handleSaveStudent = async (e) => {
    e.preventDefault();
    setFormError("");

    const roll = studentForm.roll.trim().toUpperCase();
    const name = studentForm.name.trim();
    const section = studentForm.section.trim();

    if (!roll || !name || !section) {
      setFormError("Roll Number, Student Name, and Section are required.");
      return;
    }

    setIsSavingStudent(true);
    try {
      if (editingStudent) {
        await updateStudent(editingStudent.id || editingStudent.roll, { roll, name, section });
        onShowToast(`Updated student ${roll} (${name.toUpperCase()})`, "success");
      } else {
        await createStudent({ roll, name, section });
        onShowToast(`Added student ${roll} (${name.toUpperCase()})`, "success");
      }
      await onStudentsUpdated();
      setIsFormOpen(false);
    } catch (err) {
      setFormError(err.message || "Could not save student.");
    } finally {
      setIsSavingStudent(false);
    }
  };

  const requestDeleteStudent = (student) => {
    setConfirmState({
      type: "delete-single",
      title: "Delete Student",
      message: `Remove ${student.name} (${student.roll}) from section ${student.section}?`,
      details: "Previous attendance records will preserve this student's snapshot.",
      confirmLabel: "Delete Student",
      confirmVariant: "danger",
      payload: student
    });
  };

  const requestBulkDelete = () => {
    if (selectedRolls.size === 0) return;
    setConfirmState({
      type: "delete-bulk",
      title: "Delete Selected Students",
      message: `Are you sure you want to delete ${selectedRolls.size} selected student(s) from the database?`,
      details: "Historical attendance sessions will remain untouched.",
      confirmLabel: `Delete ${selectedRolls.size} Student(s)`,
      confirmVariant: "danger"
    });
  };

  const handleBulkMoveSection = async () => {
    const target = bulkTargetSection.trim();
    if (!target) {
      onShowToast("Enter or select a target section first.", "warning");
      return;
    }
    if (selectedRolls.size === 0) return;
    try {
      const res = await bulkUpdateStudentSection(Array.from(selectedRolls), target);
      await onStudentsUpdated();
      setSelectedRolls(new Set());
      setBulkTargetSection("");
      onShowToast(res.message || `Moved students to ${target}`, "success");
    } catch (err) {
      onShowToast(err.message || "Bulk section update failed", "danger");
    }
  };

  // --- Excel / CSV Import Handlers ---
  const resetImportState = () => {
    setParsedWorkbook(null);
    setSelectedSheet("");
    setColumnMapping({ rollCol: -1, nameCol: -1, sectionCol: -1 });
    setDefaultSection("");
    setScopedTargetSection("");
    setImportError("");
    setPreviewFilter("all");
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    setIsParsingFile(true);
    setImportError("");
    try {
      const parsed = await parseSpreadsheetFile(file);
      const firstSheet = parsed.sheetNames[0];
      const detected = detectStudentColumnMapping(parsed.sheets[firstSheet].headers);

      setParsedWorkbook(parsed);
      setSelectedSheet(firstSheet);
      setColumnMapping(detected);
      setPreviewFilter("all");

      // Suggest default section if section filter is active and no scoped preset is set
      if (!scopedTargetSection && sectionFilter !== "all") {
        setDefaultSection(sectionFilter);
      }
      onShowToast(`Parsed "${parsed.fileName}" (${parsed.sheets[firstSheet].rows.length} rows)`, "info");
    } catch (err) {
      setParsedWorkbook(null);
      setImportError(err.message || "Failed to parse spreadsheet file.");
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleSheetChange = (sheetName) => {
    setSelectedSheet(sheetName);
    if (parsedWorkbook?.sheets[sheetName]) {
      setColumnMapping(detectStudentColumnMapping(parsedWorkbook.sheets[sheetName].headers));
    }
  };

  const importValidation = useMemo(() => {
    if (!parsedWorkbook || !selectedSheet || !parsedWorkbook.sheets[selectedSheet]) {
      return { evaluated: [], validRows: [], invalidRows: [], duplicateCount: 0 };
    }
    return validateStudentImportRows({
      rows: parsedWorkbook.sheets[selectedSheet].rows,
      mapping: columnMapping,
      defaultSection,
      existingStudents: students,
      mode: "replace",
      targetSection: scopedTargetSection || "ALL"
    });
  }, [parsedWorkbook, selectedSheet, columnMapping, defaultSection, students, scopedTargetSection]);

  const previewRowsToDisplay = useMemo(() => {
    if (previewFilter === "valid") return importValidation.validRows;
    if (previewFilter === "errors") return importValidation.invalidRows;
    return importValidation.evaluated;
  }, [importValidation, previewFilter]);

  const executeImport = async () => {
    setIsImporting(true);
    setImportError("");
    try {
      const targetSec = scopedTargetSection || "ALL";
      const res = await importStudentsBulk({
        mode: "replace",
        targetSection: targetSec,
        students: importValidation.validRows.map((r) => ({
          roll: r.roll,
          name: r.name,
          section: scopedTargetSection || r.section
        }))
      });
      setSelectedRolls(new Set());
      await onStudentsUpdated();
      onShowToast(
        res.message || `Replaced student list with ${importValidation.validRows.length} student(s)!`,
        "success"
      );
      resetImportState();
      setShowImportPanel(false);
    } catch (err) {
      setImportError(err.message || "Failed to save imported students.");
    } finally {
      setIsImporting(false);
    }
  };

  const handleClickConfirmImport = () => {
    setImportError("");
    if (importValidation.validRows.length === 0) {
      setImportError("There are no valid rows to import. Check column mapping and fix errors.");
      return;
    }
    executeImport();
  };

  const handleConfirmDialogAction = async () => {
    if (!confirmState) return;
    setIsConfirmLoading(true);
    try {
      if (confirmState.type === "delete-single") {
        const s = confirmState.payload;
        await deleteStudent(s.id || s.roll);
        setSelectedRolls((prev) => {
          const next = new Set(prev);
          next.delete(s.roll);
          return next;
        });
        await onStudentsUpdated();
        onShowToast(`Deleted student ${s.roll}`, "info");
      } else if (confirmState.type === "delete-bulk") {
        const res = await bulkDeleteStudents(Array.from(selectedRolls));
        setSelectedRolls(new Set());
        await onStudentsUpdated();
        onShowToast(res.message || "Selected students deleted", "info");
      } else if (confirmState.type === "clear-all") {
        const res = await clearAllStudents(students.map((s) => s.roll));
        setSelectedRolls(new Set());
        await onStudentsUpdated();
        onShowToast(res.message || "Cleared all students", "info");
      }
      setConfirmState(null);
    } catch (err) {
      onShowToast(err.message || "Action failed", "danger");
    } finally {
      setIsConfirmLoading(false);
    }
  };

  const requestClearAllStudents = () => {
    if (students.length === 0) return;
    setConfirmState({
      type: "clear-all",
      title: "Clear All Students",
      message: `Are you sure you want to remove all ${students.length} student(s) from the database?`,
      details:
        "This clears the current student roster so you can start fresh or upload a new Excel sheet. Historical attendance records will remain preserved.",
      confirmLabel: "Clear All Students",
      confirmVariant: "danger"
    });
  };

  return (
    <section className="management-section" aria-label="Student Management">
      {/* Header Card */}
      <div className="mgmt-hero-card">
        <div className="mgmt-hero-left">
          <span className="mgmt-eyebrow">Roster & Excel Import</span>
          <h2 className="mgmt-title">Student Management</h2>
          <p className="mgmt-subtitle">
            {students.length} student{students.length === 1 ? "" : "s"} across{" "}
            {allSections.length} {allSections.length === 1 ? "section" : "sections"} &bull; Add
            students, upload a new Excel sheet, or clear all students.
          </p>
        </div>

        <div className="mgmt-hero-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={openAddModal}>
            ➕ Add Student
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setShowImportPanel((v) => !v);
            }}
          >
            {showImportPanel ? "✕ Close Excel Upload" : "📤 Upload New Students Excel"}
          </button>
          <button
            type="button"
            className="btn btn-danger-outline btn-sm"
            onClick={requestClearAllStudents}
            disabled={students.length === 0}
            title="Clear all students from the roster"
          >
            🗑️ Clear All Students
          </button>
        </div>
      </div>

      {/* Excel / CSV Import Panel */}
      {showImportPanel && (
        <div className="import-studio-card">
          <div className="import-studio-header">
            <div>
              <h3 style={{ margin: 0, fontSize: "1.05rem" }}>
                📥 Import Students from Excel or CSV
              </h3>
              <p className="text-sm text-muted" style={{ margin: "4px 0 0 0" }}>
                Upload <code>.xlsx</code>, <code>.xls</code>, or <code>.csv</code>, map columns,
                and confirm to replace the existing student roster with this sheet.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={downloadStudentImportTemplate}
            >
              📥 Sample Template (.xlsx)
            </button>
          </div>

          {/* Drag and Drop Area */}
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
              handleFileUpload(e.dataTransfer.files?.[0]);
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
                handleFileUpload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <div className="dropzone-icon">{isParsingFile ? "⏳" : "📄"}</div>
            <div className="dropzone-title">
              {isParsingFile
                ? "Reading and parsing spreadsheet..."
                : parsedWorkbook
                  ? `Uploaded: ${parsedWorkbook.fileName} (Click or drop another file to replace)`
                  : "Drag & drop your student Excel/CSV file here, or click to browse"}
            </div>
            <div className="dropzone-sub">
              Expected columns: S.No (optional), Roll Number, Student Name, Section
            </div>
          </div>

          {importError && (
            <div className="alert-banner alert-danger" role="alert">
              {importError}
            </div>
          )}

          {/* Column Mapping & Validation Preview */}
          {parsedWorkbook && selectedSheet && (
            <div className="import-config-area">
              {/* Sheet & Column Mapping */}
              <div className="mapping-grid">
                {parsedWorkbook.sheetNames.length > 1 && (
                  <div className="form-field">
                    <label htmlFor="imp-sheet">Worksheet</label>
                    <select
                      id="imp-sheet"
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
                  <label htmlFor="imp-roll-col">Roll Number Column *</label>
                  <select
                    id="imp-roll-col"
                    className="input-control input-sm"
                    value={columnMapping.rollCol}
                    onChange={(e) =>
                      setColumnMapping({ ...columnMapping, rollCol: Number(e.target.value) })
                    }
                  >
                    <option value={-1}>-- Select Column --</option>
                    {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="imp-name-col">Student Name Column *</label>
                  <select
                    id="imp-name-col"
                    className="input-control input-sm"
                    value={columnMapping.nameCol}
                    onChange={(e) =>
                      setColumnMapping({ ...columnMapping, nameCol: Number(e.target.value) })
                    }
                  >
                    <option value={-1}>-- Select Column --</option>
                    {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="imp-sec-col">Section Column</label>
                  <select
                    id="imp-sec-col"
                    className="input-control input-sm"
                    value={columnMapping.sectionCol}
                    onChange={(e) =>
                      setColumnMapping({ ...columnMapping, sectionCol: Number(e.target.value) })
                    }
                  >
                    <option value={-1}>-- Use Default Section Below --</option>
                    {parsedWorkbook.sheets[selectedSheet].headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="imp-default-sec">Default Section (Fallback)</label>
                  <input
                    id="imp-default-sec"
                    type="text"
                    list="student-section-suggestions"
                    className="input-control input-sm"
                    placeholder="e.g. CSE-A"
                    value={defaultSection}
                    onChange={(e) => setDefaultSection(e.target.value)}
                  />
                </div>
              </div>

              {students.length > 0 && (
                <div className="alert-banner alert-info" style={{ fontSize: "0.82rem" }}>
                  {scopedTargetSection ? (
                    <>
                      ⚠️ Confirming this upload will replace existing students in{" "}
                      <strong>Section {scopedTargetSection}</strong> with the valid students from
                      this file (other sections and attendance history remain preserved).
                    </>
                  ) : (
                    <>
                      ⚠️ Confirming this upload will erase all {students.length} existing
                      student(s) and replace them with the valid students from this file.
                      Attendance history remains preserved.
                    </>
                  )}
                </div>
              )}

              {/* Validation Stats & Filter */}
              <div className="preview-toolbar">
                <div className="preview-summary-bar">
                  <span className="badge-pill badge-neutral">
                    Total Rows: {importValidation.evaluated.length}
                  </span>
                  <span className="badge-pill badge-success">
                    Valid: {importValidation.validRows.length}
                  </span>
                  <span className="badge-pill badge-danger">
                    Invalid / Errors: {importValidation.invalidRows.length}
                  </span>
                  {importValidation.duplicateCount > 0 && (
                    <span className="badge-pill badge-warning">
                      Duplicate Rolls: {importValidation.duplicateCount}
                    </span>
                  )}
                </div>

                <div className="filter-group">
                  <button
                    type="button"
                    className={`filter-btn ${previewFilter === "all" ? "active" : ""}`}
                    onClick={() => setPreviewFilter("all")}
                  >
                    All ({importValidation.evaluated.length})
                  </button>
                  <button
                    type="button"
                    className={`filter-btn ${previewFilter === "valid" ? "active" : ""}`}
                    onClick={() => setPreviewFilter("valid")}
                  >
                    Valid ({importValidation.validRows.length})
                  </button>
                  <button
                    type="button"
                    className={`filter-btn ${previewFilter === "errors" ? "active" : ""}`}
                    onClick={() => setPreviewFilter("errors")}
                  >
                    Errors ({importValidation.invalidRows.length})
                  </button>
                </div>
              </div>

              {/* Preview Table */}
              <div
                className="table-responsive"
                style={{ maxHeight: "320px" }}
                role="region"
                tabIndex={0}
                aria-label="Import Preview Table"
              >
                <table className="roster-table">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: "70px" }}>Row</th>
                      <th scope="col">Roll Number</th>
                      <th scope="col">Student Name</th>
                      <th scope="col">Section</th>
                      <th scope="col">Validation Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRowsToDisplay.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: "center", padding: "1.5rem" }}>
                          No rows match this preview filter.
                        </td>
                      </tr>
                    ) : (
                      previewRowsToDisplay.map((row) => (
                        <tr
                          key={row.excelRow}
                          className={row.errors.length > 0 ? "row-absent" : ""}
                        >
                          <td className="text-muted">#{row.excelRow}</td>
                          <td className="font-mono" style={{ fontWeight: 700 }}>
                            {row.roll || <span className="text-danger">Missing</span>}
                          </td>
                          <td>{row.name || <span className="text-danger">Missing</span>}</td>
                          <td>{row.section || <span className="text-danger">Missing</span>}</td>
                          <td>
                            {row.errors.length > 0 ? (
                              <span className="status-badge badge-absent">
                                ✕ {row.errors.join(" • ")}
                              </span>
                            ) : row.status === "update" ? (
                              <span className="status-badge badge-warning-soft">
                                ↻ Will Update Existing
                              </span>
                            ) : row.status === "replace" ? (
                              <span className="status-badge badge-warning-soft">
                                ⇄ Will Replace
                              </span>
                            ) : (
                              <span className="status-badge badge-present">✓ Ready (New)</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Confirm / Cancel Import Actions */}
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
                  Cancel Import
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleClickConfirmImport}
                  disabled={
                    isImporting ||
                    importValidation.validRows.length === 0
                  }
                >
                  {isImporting
                    ? "Saving to Database..."
                    : `Confirm & Save ${importValidation.validRows.length} Valid Student(s)`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search & Section Filter Bar */}
      <div className="toolbar-section">
        <div className="search-wrapper">
          <span className="search-icon" aria-hidden="true">🔍</span>
          <input
            type="text"
            className="search-input"
            placeholder="Search by roll number, student name, or section..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search students"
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
          <label htmlFor="stuSectionFilter" className="control-label" style={{ fontSize: "0.75rem" }}>
            SECTION:
          </label>
          <select
            id="stuSectionFilter"
            className="input-control input-sm"
            value={sectionFilter}
            onChange={(e) => {
              setSectionFilter(e.target.value);
              setSelectedRolls(new Set());
            }}
          >
            <option value="all">All Sections ({students.length})</option>
            {allSections.map((sec) => (
              <option key={sec} value={sec}>
                {sec} ({sectionCounts[sec] || 0})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Bulk Actions Strip */}
      {selectedRolls.size > 0 && (
        <div className="bulk-actions-bar">
          <div className="bulk-info">
            <strong>{selectedRolls.size}</strong> student(s) selected
            <button
              type="button"
              className="btn-link-subtle"
              onClick={() => setSelectedRolls(new Set())}
            >
              Clear selection
            </button>
          </div>
          <div className="bulk-controls">
            <input
              type="text"
              list="student-section-suggestions"
              className="input-control input-sm"
              placeholder="Target section (e.g. CSE-B)"
              value={bulkTargetSection}
              onChange={(e) => setBulkTargetSection(e.target.value)}
              style={{ maxWidth: "180px" }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleBulkMoveSection}
            >
              ⇄ Move Section
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={requestBulkDelete}
            >
              🗑️ Delete Selected
            </button>
          </div>
        </div>
      )}

      {/* Students Table */}
      <div
        className="table-responsive"
        role="region"
        tabIndex={0}
        aria-labelledby="students-db-caption"
      >
        <table className="roster-table sortable-roster-table">
          <caption id="students-db-caption" className="sr-only">
            Student Database ({filteredStudents.length} students shown)
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: "44px", textAlign: "center" }}>
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAllFiltered}
                  aria-label="Select all filtered students"
                />
              </th>
              <th scope="col" style={{ width: "60px" }}>S.No</th>
              <th
                scope="col"
                aria-sort={sortConfig.key === "roll" ? sortConfig.direction : undefined}
              >
                <button
                  type="button"
                  className="sort-header-btn"
                  aria-description="Sortable"
                  onClick={() => handleSort("roll")}
                >
                  Roll Number
                  <span className="sort-indicator" aria-hidden="true">
                    {sortConfig.key === "roll"
                      ? sortConfig.direction === "ascending"
                        ? " ▲"
                        : " ▼"
                      : " ↕"}
                  </span>
                </button>
              </th>
              <th
                scope="col"
                aria-sort={sortConfig.key === "name" ? sortConfig.direction : undefined}
              >
                <button
                  type="button"
                  className="sort-header-btn"
                  aria-description="Sortable"
                  onClick={() => handleSort("name")}
                >
                  Student Name
                  <span className="sort-indicator" aria-hidden="true">
                    {sortConfig.key === "name"
                      ? sortConfig.direction === "ascending"
                        ? " ▲"
                        : " ▼"
                      : " ↕"}
                  </span>
                </button>
              </th>
              <th
                scope="col"
                aria-sort={sortConfig.key === "section" ? sortConfig.direction : undefined}
              >
                <button
                  type="button"
                  className="sort-header-btn"
                  aria-description="Sortable"
                  onClick={() => handleSort("section")}
                >
                  Section
                  <span className="sort-indicator" aria-hidden="true">
                    {sortConfig.key === "section"
                      ? sortConfig.direction === "ascending"
                        ? " ▲"
                        : " ▼"
                      : " ↕"}
                  </span>
                </button>
              </th>
              <th scope="col" style={{ textAlign: "right", width: "160px" }}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty-state" style={{ padding: "2.5rem" }}>
                  No students match your current search or section filter.
                </td>
              </tr>
            ) : (
              filteredStudents.map((student, idx) => {
                const isChecked = selectedRolls.has(student.roll);
                return (
                  <tr key={student.roll} className={isChecked ? "row-selected" : ""}>
                    <td style={{ textAlign: "center" }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectRow(student.roll)}
                        aria-label={`Select ${student.name} (${student.roll})`}
                      />
                    </td>
                    <td className="text-muted">{idx + 1}</td>
                    <td className="font-mono" style={{ fontWeight: 700 }}>
                      {student.roll}
                    </td>
                    <td style={{ fontWeight: 500 }}>{student.name}</td>
                    <td>
                      <span className="tt-section-badge">{student.section || "Unassigned"}</span>
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <button
                        type="button"
                        className="btn btn-xs btn-secondary"
                        onClick={() => openEditModal(student)}
                        style={{ marginRight: "6px" }}
                      >
                        ✏️ Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-danger-outline"
                        onClick={() => requestDeleteStudent(student)}
                        aria-label={`Delete ${student.name}`}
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

      <datalist id="student-section-suggestions">
        {allSections.map((sec) => (
          <option key={sec} value={sec} />
        ))}
      </datalist>

      {/* Add / Edit Student Native Dialog */}
      <dialog
        ref={formDialogRef}
        className="native-dialog modal-md"
        aria-labelledby="stu-form-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!isSavingStudent) setIsFormOpen(false);
        }}
      >
        <form onSubmit={handleSaveStudent} className="native-dialog-card">
          <div className="modal-header">
            <div className="modal-title-group">
              <span className="modal-icon" aria-hidden="true">👤</span>
              <h2 id="stu-form-title" className="modal-title" style={{ margin: 0 }}>
                {editingStudent ? "Edit Student" : "Add New Student"}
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

            <div className="form-field">
              <label htmlFor="stu-roll">Roll Number *</label>
              <input
                id="stu-roll"
                type="text"
                className="input-control"
                placeholder="e.g. 241FA04001"
                value={studentForm.roll}
                onChange={(e) => setStudentForm({ ...studentForm, roll: e.target.value })}
                autoFocus
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="stu-name">Student Name *</label>
              <input
                id="stu-name"
                type="text"
                className="input-control"
                placeholder="e.g. SRUJANA"
                value={studentForm.name}
                onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="stu-section">Section *</label>
              <input
                id="stu-section"
                type="text"
                list="student-section-suggestions"
                className="input-control"
                placeholder="e.g. CSE-A or CSE - Sec 1"
                value={studentForm.section}
                onChange={(e) => setStudentForm({ ...studentForm, section: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="modal-footer" style={{ justifyContent: "flex-end", gap: "0.75rem" }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setIsFormOpen(false)}
              disabled={isSavingStudent}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={isSavingStudent}>
              {isSavingStudent ? "Saving..." : editingStudent ? "Save Changes" : "Add Student"}
            </button>
          </div>
        </form>
      </dialog>

      {/* Shared Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel}
        confirmVariant={confirmState?.confirmVariant}
        isLoading={isConfirmLoading}
        onConfirm={handleConfirmDialogAction}
        onCancel={() => setConfirmState(null)}
      />
    </section>
  );
}
