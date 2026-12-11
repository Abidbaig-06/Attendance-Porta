import React, { useState, useMemo, useRef } from "react";
import {
  parseSpreadsheetFile,
  detectStudentColumnMapping,
  validateStudentImportRows,
  detectAndParseGridTimetable,
  detectTimetableColumnMapping,
  validateTimetableImportRows,
  downloadStudentImportTemplate,
  downloadTimetableImportTemplate
} from "../utils/excel";
import {
  createSection,
  importStudentsBulk,
  importTimetableBulk
} from "../services/api";

export default function SetupEntryPage({ onSetupComplete, onShowToast, authUser, onSignOut }) {
  // Step 1: Section
  const [sectionNumber, setSectionNumber] = useState("");
  const [sectionNote, setSectionNote] = useState("");

  // Step 2: Students Excel
  const studentFileRef = useRef(null);
  const [stuDragOver, setStuDragOver] = useState(false);
  const [stuFileName, setStuFileName] = useState("");
  const [stuWorkbook, setStuWorkbook] = useState(null);
  const [stuMapping, setStuMapping] = useState({ rollCol: -1, nameCol: -1, sectionCol: -1 });
  const [stuError, setStuError] = useState("");

  // Step 3: Timetable Excel
  const ttFileRef = useRef(null);
  const [ttDragOver, setTtDragOver] = useState(false);
  const [ttFileName, setTtFileName] = useState("");
  const [ttWorkbook, setTtWorkbook] = useState(null);
  const [ttMapping, setTtMapping] = useState({});
  const [ttError, setTtError] = useState("");

  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const cleanSection = sectionNumber.trim().replace(/\s+/g, " ");

  // Handle Students File Upload
  const handleStudentFile = async (file) => {
    if (!file) return;
    setStuError("");
    setSubmitError("");
    try {
      const parsed = await parseSpreadsheetFile(file);
      const firstSheet = parsed.sheetNames[0];
      const sheetObj = parsed.sheets[firstSheet];
      const detected = detectStudentColumnMapping(sheetObj.headers);

      setStuWorkbook(sheetObj);
      setStuFileName(parsed.fileName);
      setStuMapping(detected);
    } catch (err) {
      setStuWorkbook(null);
      setStuFileName("");
      setStuError(err.message || "Could not read student Excel file.");
    }
  };

  const studentPreview = useMemo(() => {
    if (!stuWorkbook) return { validRows: [], invalidRows: [], evaluated: [] };
    return validateStudentImportRows({
      rows: stuWorkbook.rows,
      mapping: stuMapping,
      defaultSection: cleanSection || "1",
      existingStudents: [],
      mode: "replace",
      targetSection: cleanSection || "1"
    });
  }, [stuWorkbook, stuMapping, cleanSection]);

  // Handle Timetable File Upload
  const handleTimetableFile = async (file) => {
    if (!file) return;
    setTtError("");
    setSubmitError("");
    try {
      const parsed = await parseSpreadsheetFile(file);
      const firstSheet = parsed.sheetNames[0];
      const sheetObj = parsed.sheets[firstSheet];
      const gridCheck = detectAndParseGridTimetable(sheetObj, cleanSection || "1");

      setTtWorkbook(sheetObj);
      setTtFileName(parsed.fileName);

      if (!gridCheck.isGrid) {
        setTtMapping(detectTimetableColumnMapping(sheetObj.headers));
      }
    } catch (err) {
      setTtWorkbook(null);
      setTtFileName("");
      setTtError(err.message || "Could not read timetable Excel file.");
    }
  };

  const timetablePreview = useMemo(() => {
    if (!ttWorkbook) return { isGrid: false, validRows: [], invalidRows: [], evaluated: [] };
    const gridResult = detectAndParseGridTimetable(ttWorkbook, cleanSection || "1");
    if (gridResult.isGrid) return gridResult;
    return {
      isGrid: false,
      ...validateTimetableImportRows({
        rows: ttWorkbook.rows,
        mapping: ttMapping,
        defaultSection: cleanSection || "1"
      })
    };
  }, [ttWorkbook, ttMapping, cleanSection]);

  const step1Done = Boolean(cleanSection);
  const step2Done = studentPreview.validRows.length > 0;
  const step3Done = timetablePreview.validRows.length > 0;
  const canSubmit = step1Done && step2Done && step3Done && !isSubmitting;

  const handleSubmitAll = async (e) => {
    e.preventDefault();
    setSubmitError("");

    if (!step1Done) {
      setSubmitError("Step 1: Please enter your Section number.");
      return;
    }
    if (!step2Done) {
      setSubmitError("Step 2: Please upload a valid Students Excel sheet.");
      return;
    }
    if (!step3Done) {
      setSubmitError("Step 3: Please upload a valid Timetable Excel sheet.");
      return;
    }

    setIsSubmitting(true);
    try {
      // 1. Create Section
      await createSection({
        name: cleanSection,
        description: sectionNote.trim()
      });

      // 2. Import Students into that Section
      await importStudentsBulk({
        mode: "replace",
        targetSection: cleanSection,
        students: studentPreview.validRows.map((s) => ({
          roll: s.roll,
          name: s.name,
          section: cleanSection
        }))
      });

      // 3. Import Timetable for that Section
      await importTimetableBulk({
        mode: "replace",
        targetSection: cleanSection,
        entries: timetablePreview.validRows.map((t) => ({
          day: t.day,
          startTime: t.startTime,
          endTime: t.endTime,
          subject: t.subject,
          section: cleanSection,
          classroom: t.classroom,
          faculty: t.faculty,
          facultyPhone: t.facultyPhone,
          color: t.color
        }))
      });

      try {
        localStorage.setItem("portal_setup_completed", "true");
      } catch (err) {}

      if (onShowToast) {
        onShowToast(
          `Setup complete! Section "${cleanSection}" loaded with ${studentPreview.validRows.length} students & ${timetablePreview.validRows.length} timetable slots.`,
          "success"
        );
      }

      await onSetupComplete(cleanSection);
    } catch (err) {
      setSubmitError(err.message || "Could not complete initial setup. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="setup-entry-wrapper">
      <form className="setup-entry-card" onSubmit={handleSubmitAll}>
        {/* Top Brand Header */}
        <div className="setup-entry-header" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            <div className="brand-logo" aria-hidden="true">AP</div>
            <div>
              <span className="mgmt-eyebrow">First-Time Portal Setup</span>
              <h1 className="setup-entry-title">Welcome to Faculty Attendance Portal</h1>
              <p className="setup-entry-subtitle">
                {authUser
                  ? `Signed in as ${authUser.email}. Complete these 3 steps once to save your portal to the cloud database.`
                  : "Complete these 3 steps once to initialize your local portal. All data stays stored on your own computer."}
              </p>
            </div>
          </div>
          {authUser && onSignOut && (
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={onSignOut}
              style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }}
            >
              🚪 Sign Out
            </button>
          )}
        </div>

        {/* Option 1: Add Your Section */}
        <div className={`setup-step-box ${step1Done ? "setup-step-done" : ""}`}>
          <div className="setup-step-header">
            <span className="setup-step-badge">{step1Done ? "✓" : "1"}</span>
            <div>
              <h2 className="setup-step-title">Add Your Section</h2>
              <p className="setup-step-desc">
                Enter your section number (e.g., 1, 2, CSE-A). Both uploads below will be linked
                to this section.
              </p>
            </div>
          </div>

          <div className="setup-section-inputs">
            <input
              type="text"
              className="input-control"
              placeholder="Section number (e.g. 1, 2, CSE-A) *"
              value={sectionNumber}
              onChange={(e) => {
                setSectionNumber(e.target.value);
                setSubmitError("");
              }}
              aria-label="Section number"
              autoFocus
              required
            />
            <input
              type="text"
              className="input-control"
              placeholder="Room / Note (optional)"
              value={sectionNote}
              onChange={(e) => setSectionNote(e.target.value)}
              aria-label="Room or note"
            />
          </div>
        </div>

        {/* Option 2 & 3 Side-by-Side */}
        <div className="setup-uploads-grid">
          {/* Option 2: Upload Your Students Excel Sheet */}
          <div className={`setup-step-box ${step2Done ? "setup-step-done" : ""}`}>
            <div className="setup-step-header">
              <span className="setup-step-badge">{step2Done ? "✓" : "2"}</span>
              <div style={{ flex: 1 }}>
                <h2 className="setup-step-title">Upload Your Students Excel Sheet</h2>
                <p className="setup-step-desc">Supports .xlsx, .xls, or .csv</p>
              </div>
              <button
                type="button"
                className="btn-link-subtle"
                onClick={downloadStudentImportTemplate}
                title="Download sample student Excel file"
              >
                Sample
              </button>
            </div>

            <div
              className={`dropzone-box setup-dropzone ${stuDragOver ? "dropzone-active" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setStuDragOver(true);
              }}
              onDragLeave={() => setStuDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setStuDragOver(false);
                handleStudentFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => studentFileRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  studentFileRef.current?.click();
                }
              }}
            >
              <input
                ref={studentFileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                style={{ display: "none" }}
                onChange={(e) => {
                  handleStudentFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div className="dropzone-icon">👥</div>
              <div className="dropzone-title">
                {stuFileName || "Click or drag Students Excel sheet here"}
              </div>
              <div className="dropzone-sub">Roll Number, Student Name</div>
            </div>

            {stuError && <div className="alert-banner alert-danger">{stuError}</div>}

            {stuWorkbook && (
              <div className="setup-upload-status">
                {studentPreview.validRows.length > 0 ? (
                  <span className="status-badge badge-present">
                    ✓ {studentPreview.validRows.length} valid student(s) ready
                    {studentPreview.invalidRows.length > 0
                      ? ` (${studentPreview.invalidRows.length} skipped)`
                      : ""}
                  </span>
                ) : (
                  <div className="setup-remap-box">
                    <span className="status-badge badge-absent">
                      ✕ Could not detect Roll / Name columns — select below:
                    </span>
                    <div className="form-row-2" style={{ marginTop: "8px" }}>
                      <select
                        className="input-control input-sm"
                        value={stuMapping.rollCol}
                        onChange={(e) =>
                          setStuMapping({ ...stuMapping, rollCol: Number(e.target.value) })
                        }
                      >
                        <option value={-1}>Roll Number Col</option>
                        {stuWorkbook.headers.map((h, i) => (
                          <option key={i} value={i}>{h}</option>
                        ))}
                      </select>
                      <select
                        className="input-control input-sm"
                        value={stuMapping.nameCol}
                        onChange={(e) =>
                          setStuMapping({ ...stuMapping, nameCol: Number(e.target.value) })
                        }
                      >
                        <option value={-1}>Student Name Col</option>
                        {stuWorkbook.headers.map((h, i) => (
                          <option key={i} value={i}>{h}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Option 3: Upload Your Timetable */}
          <div className={`setup-step-box ${step3Done ? "setup-step-done" : ""}`}>
            <div className="setup-step-header">
              <span className="setup-step-badge">{step3Done ? "✓" : "3"}</span>
              <div style={{ flex: 1 }}>
                <h2 className="setup-step-title">Upload Your Timetable</h2>
                <p className="setup-step-desc">Auto-detects Grid &amp; Table Excel sheets</p>
              </div>
              <button
                type="button"
                className="btn-link-subtle"
                onClick={downloadTimetableImportTemplate}
                title="Download sample timetable Excel file"
              >
                Sample
              </button>
            </div>

            <div
              className={`dropzone-box setup-dropzone ${ttDragOver ? "dropzone-active" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setTtDragOver(true);
              }}
              onDragLeave={() => setTtDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setTtDragOver(false);
                handleTimetableFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => ttFileRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  ttFileRef.current?.click();
                }
              }}
            >
              <input
                ref={ttFileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                style={{ display: "none" }}
                onChange={(e) => {
                  handleTimetableFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div className="dropzone-icon">📅</div>
              <div className="dropzone-title">
                {ttFileName || "Click or drag Timetable Excel sheet here"}
              </div>
              <div className="dropzone-sub">Weekly Grid or Day / Time / Subject</div>
            </div>

            {ttError && <div className="alert-banner alert-danger">{ttError}</div>}

            {ttWorkbook && (
              <div className="setup-upload-status">
                {timetablePreview.validRows.length > 0 ? (
                  <span className="status-badge badge-present">
                    ✓ {timetablePreview.validRows.length} timetable session(s) ready
                    {timetablePreview.isGrid ? " (Grid Auto-Detected)" : ""}
                  </span>
                ) : (
                  <div className="setup-remap-box">
                    <span className="status-badge badge-absent">
                      ✕ Could not detect Day / Time / Subject — select columns:
                    </span>
                    <div className="form-row-2" style={{ marginTop: "8px" }}>
                      <select
                        className="input-control input-sm"
                        value={ttMapping.dayCol ?? -1}
                        onChange={(e) =>
                          setTtMapping({ ...ttMapping, dayCol: Number(e.target.value) })
                        }
                      >
                        <option value={-1}>Day Col</option>
                        {ttWorkbook.headers.map((h, i) => (
                          <option key={i} value={i}>{h}</option>
                        ))}
                      </select>
                      <select
                        className="input-control input-sm"
                        value={ttMapping.timeCol ?? -1}
                        onChange={(e) =>
                          setTtMapping({ ...ttMapping, timeCol: Number(e.target.value) })
                        }
                      >
                        <option value={-1}>Time Col</option>
                        {ttWorkbook.headers.map((h, i) => (
                          <option key={i} value={i}>{h}</option>
                        ))}
                      </select>
                      <select
                        className="input-control input-sm"
                        value={ttMapping.subjectCol ?? -1}
                        onChange={(e) =>
                          setTtMapping({ ...ttMapping, subjectCol: Number(e.target.value) })
                        }
                      >
                        <option value={-1}>Subject Col</option>
                        {ttWorkbook.headers.map((h, i) => (
                          <option key={i} value={i}>{h}</option>
                        ))}
                      </select>
                      <select
                        className="input-control input-sm"
                        value={ttMapping.roomCol ?? -1}
                        onChange={(e) =>
                          setTtMapping({ ...ttMapping, roomCol: Number(e.target.value) })
                        }
                      >
                        <option value={-1}>Room Col</option>
                        {ttWorkbook.headers.map((h, i) => (
                          <option key={i} value={i}>{h}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {submitError && (
          <div className="alert-banner alert-danger" role="alert">
            {submitError}
          </div>
        )}

        {/* Submit Button */}
        <div className="setup-submit-footer">
          <button
            type="submit"
            className="btn btn-primary setup-submit-btn"
            disabled={!canSubmit}
          >
            {isSubmitting
              ? "Saving Setup & Launching Portal..."
              : "🚀 Submit & Open Attendance Portal"}
          </button>
          {!canSubmit && !isSubmitting && (
            <p className="text-xs text-muted" style={{ margin: "6px 0 0 0", textAlign: "center" }}>
              Enter your Section number and upload both Excel files above to continue.
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
