import React, { useState, useMemo } from "react";
import ConfirmDialog from "../ConfirmDialog";
import { createSection, deleteSection } from "../../services/api";

export default function SectionsView({
  sections = [],
  students = [],
  timetable = [],
  onSectionsUpdated,
  onSelectSectionForAttendance,
  onUploadStudentsForSection,
  onUploadTimetableForSection,
  onShowToast
}) {
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [formError, setFormError] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [alsoDeleteData, setAlsoDeleteData] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);

  const enrichedSections = useMemo(() => {
    const map = new Map();

    sections.forEach((s) => {
      const clean = String(s.name || "").trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), {
          id: s.id || clean,
          name: clean,
          description: s.description || "",
          studentRolls: [],
          timetableIds: []
        });
      }
    });

    students.forEach((st) => {
      const sec = String(st.section || "").trim();
      if (!sec) return;
      const key = sec.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          id: sec,
          name: sec,
          description: "",
          studentRolls: [],
          timetableIds: []
        });
      }
      map.get(key).studentRolls.push(st.roll);
    });

    timetable.forEach((tt) => {
      const sec = String(tt.section || "").trim();
      if (!sec) return;
      const key = sec.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          id: sec,
          name: sec,
          description: "",
          studentRolls: [],
          timetableIds: []
        });
      }
      map.get(key).timetableIds.push(tt.id);
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [sections, students, timetable]);

  const handleAddSection = async (e) => {
    e.preventDefault();
    setFormError("");
    const clean = newName.trim().replace(/\s+/g, " ");
    if (!clean) {
      setFormError("Section number is required.");
      return;
    }

    if (enrichedSections.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
      setFormError(`Section "${clean}" already exists.`);
      return;
    }

    setIsAdding(true);
    try {
      await createSection({ name: clean, description: newDescription.trim() });
      setNewName("");
      setNewDescription("");
      await onSectionsUpdated(false);
      onShowToast(`Added section "${clean}"`, "success");
    } catch (err) {
      setFormError(err.message || "Could not add section.");
    } finally {
      setIsAdding(false);
    }
  };

  const requestDeleteSection = (secObj) => {
    setAlsoDeleteData(secObj.studentRolls.length > 0 || secObj.timetableIds.length > 0);
    setDeleteTarget(secObj);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const hasLinked =
        deleteTarget.studentRolls.length > 0 || deleteTarget.timetableIds.length > 0;
      const cascade = hasLinked ? alsoDeleteData : false;
      await deleteSection(deleteTarget.id, {
        cascade,
        studentRolls: deleteTarget.studentRolls,
        timetableIds: deleteTarget.timetableIds
      });
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      await onSectionsUpdated(cascade, true);
      onShowToast(`Deleted section "${deletedName}"`, "info");
    } catch (err) {
      onShowToast(err.message || "Failed to delete section", "danger");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section className="management-section" aria-label="Sections Management">
      {/* Header & Add Section Form */}
      <div className="mgmt-hero-card">
        <div className="mgmt-hero-left">
          <span className="mgmt-eyebrow">Class &amp; Batch Registry</span>
          <h2 className="mgmt-title">Sections Management</h2>
          <p className="mgmt-subtitle">
            {enrichedSections.length} section{enrichedSections.length === 1 ? "" : "s"} configured
            &bull; Add new sections or remove unused sections.
          </p>
        </div>

        <form onSubmit={handleAddSection} className="section-add-inline-form">
          <input
            type="text"
            className="input-control input-sm"
            placeholder="Section number (e.g. 1, 2, 3)"
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              setFormError("");
            }}
            aria-label="New section number"
            required
          />
          <input
            type="text"
            className="input-control input-sm"
            placeholder="Room / Note (optional)"
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            aria-label="Room or note"
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={isAdding}>
            {isAdding ? "Adding..." : "➕ Add Section"}
          </button>
        </form>
      </div>

      {formError && (
        <div className="alert-banner alert-danger" role="alert">
          {formError}
        </div>
      )}

      {/* Sections Grid */}
      {enrichedSections.length === 0 ? (
        <div
          className="mgmt-hero-card"
          style={{ justifyContent: "center", textAlign: "center", padding: "3rem" }}
        >
          <div>
            <p className="empty-title">No sections created yet.</p>
            <p className="empty-sub">
              Use the form above to add your first section (for example: CSE-A, CSE-B, or III-2).
            </p>
          </div>
        </div>
      ) : (
        <div className="sections-cards-grid">
          {enrichedSections.map((sec) => (
            <article key={sec.name} className="section-registry-card">
              <div className="section-card-header">
                <div>
                  <span className="tt-section-badge" style={{ fontSize: "0.85rem", padding: "4px 12px" }}>
                    🏫 {sec.name}
                  </span>
                  {sec.description && (
                    <p className="text-xs text-muted" style={{ margin: "6px 0 0 2px" }}>
                      {sec.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-xs btn-danger-outline"
                  onClick={() => requestDeleteSection(sec)}
                  title={`Delete section ${sec.name}`}
                  aria-label={`Delete section ${sec.name}`}
                >
                  🗑️ Delete
                </button>
              </div>

              <div className="section-card-stats">
                <div className="section-stat-box">
                  <span className="section-stat-num">{sec.studentRolls.length}</span>
                  <span className="section-stat-lbl">Students</span>
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary section-box-upload-btn"
                    onClick={() =>
                      onUploadStudentsForSection && onUploadStudentsForSection(sec.name)
                    }
                  >
                    📤 Upload your student
                  </button>
                </div>
                <div className="section-stat-box">
                  <span className="section-stat-num">{sec.timetableIds.length}</span>
                  <span className="section-stat-lbl">Timetable Slots</span>
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary section-box-upload-btn"
                    onClick={() =>
                      onUploadTimetableForSection && onUploadTimetableForSection(sec.name)
                    }
                  >
                    📤 Upload your timetable
                  </button>
                </div>
              </div>

              <div className="section-card-footer">
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  style={{ width: "100%" }}
                  onClick={() => onSelectSectionForAttendance(sec.name)}
                >
                  📋 Take Attendance for {sec.name}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Delete Section Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Section"
        message={
          deleteTarget
            ? `Are you sure you want to delete section "${deleteTarget.name}"?`
            : ""
        }
        details={
          deleteTarget &&
            (deleteTarget.studentRolls.length > 0 || deleteTarget.timetableIds.length > 0) ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={alsoDeleteData}
                  onChange={(e) => setAlsoDeleteData(e.target.checked)}
                />
                <span>
                  Also remove its{" "}
                  <strong>{deleteTarget.studentRolls.length} student(s)</strong> and{" "}
                  <strong>{deleteTarget.timetableIds.length} timetable slot(s)</strong> (Attendance
                  history remains preserved).
                </span>
              </label>
              {enrichedSections.length === 1 && (
                <div className="text-xs text-danger" style={{ fontWeight: 600 }}>
                  ⚠️ Since this is your only section, deleting it will log you out to the Entry
                  Setup Page.
                </div>
              )}
            </div>
          ) : (
            <span>
              {enrichedSections.length === 1
                ? "Deleting your only section will log you out and return you to the Entry Setup Page."
                : "This section has no assigned students or timetable entries. Attendance history remains preserved."}
            </span>
          )
        }
        confirmLabel="Delete Section"
        confirmVariant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
