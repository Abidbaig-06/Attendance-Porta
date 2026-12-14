import * as XLSX from "xlsx";

export const VALID_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];

const SUBJECT_PALETTE = [
  "#2563eb",
  "#059669",
  "#7c3aed",
  "#d97706",
  "#0891b2",
  "#4f46e5",
  "#ea580c",
  "#dc2626",
  "#0d9488",
  "#db2777"
];

export function sanitizeFilenamePart(value) {
  return String(value || "Export")
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "Export";
}

/**
 * Compares roll numbers in strict ascending ASCII order so digits ('0'-'9')
 * always precede alphabets ('A'-'Z') at every character position.
 */
export function compareRollNumbers(rollA, rollB) {
  const a = String(rollA || "").trim().toUpperCase();
  const b = String(rollB || "").trim().toUpperCase();
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function sortStudentsByRoll(students = []) {
  return [...students].sort((a, b) => compareRollNumbers(a?.roll, b?.roll));
}

export function compareSectionNames(secA, secB) {
  return String(secA || "")
    .trim()
    .localeCompare(String(secB || "").trim(), undefined, { numeric: true, sensitivity: "base" });
}

export function getSubjectColor(subject, explicitColor) {
  if (explicitColor && /^#[0-9A-Fa-f]{6}$/.test(explicitColor)) return explicitColor;
  const str = String(subject || "");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_PALETTE[hash % SUBJECT_PALETTE.length];
}

export function formatTimeRange(startTime, endTime) {
  if (!startTime && !endTime) return "";
  if (startTime && endTime) return `${startTime}–${endTime}`;
  return startTime || endTime;
}

/**
 * Removes timetable session-type markers like (P) Practical, (L) Lesson/Lecture, (T) Tutorial
 * from a subject title so only the actual subject name remains.
 */
export function stripSubjectSessionType(subject) {
  return String(subject || "")
    .replace(/\s*\(\s*[PLT]\s*\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeDayName(day) {
  const d = String(day || "").trim().toLowerCase();
  return (
    VALID_DAYS.find(
      (valid) => valid.toLowerCase() === d || valid.slice(0, 3).toLowerCase() === d
    ) || null
  );
}

export function normalizeTimeValue(timeStr) {
  if (timeStr === null || timeStr === undefined) return null;

  // Handle Excel numeric time fractions (0.0 to < 1.0)
  if (typeof timeStr === "number" && timeStr >= 0 && timeStr < 1) {
    const totalMinutes = Math.round(timeStr * 24 * 60);
    const h = Math.floor(totalMinutes / 60) % 24;
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  const raw = String(timeStr).trim().replace(/\./g, ":");
  const match = raw.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;

  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const meridiem = match[3] ? match[3].toUpperCase() : null;

  if (meridiem === "PM" && hours < 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;

  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function parseTimeRangeString(rangeStr, prevEndMinutes = 0) {
  const raw = String(rangeStr || "").trim();
  if (!raw) return { startTime: null, endTime: null };
  const parts = raw.split(/[-–—to]+/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length !== 2) return { startTime: null, endTime: null };

  const adjustSchoolHour = (rawPart, normalized, minAfter) => {
    if (!normalized) return null;
    const hasAmPm = /\b(am|pm)\b/i.test(rawPart);
    if (hasAmPm) return normalized;
    let [h, m] = normalized.split(":").map(Number);
    if ((h >= 1 && h <= 7) || (minAfter > 0 && h * 60 + m < minAfter && h < 12)) {
      h += 12;
    }
    if (h > 23) return normalized;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  };

  const startBase = normalizeTimeValue(parts[0]);
  const endBase = normalizeTimeValue(parts[1]);
  const startTime = adjustSchoolHour(parts[0], startBase, prevEndMinutes);
  const startMins = startTime ? timeToMinutes(startTime) : prevEndMinutes;
  const endTime = adjustSchoolHour(parts[1], endBase, startMins);

  return { startTime, endTime };
}

export function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm || "00:00").split(":").map(Number);
  return h * 60 + m;
}

/**
 * Reads an uploaded .xlsx, .xls, or .csv file into structured sheets.
 */
export async function parseSpreadsheetFile(file) {
  if (!file) throw new Error("No file selected.");

  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (!["xlsx", "xls", "csv"].includes(ext)) {
    throw new Error("Unsupported file format. Please upload a .xlsx, .xls, or .csv file.");
  }

  if (file.size === 0) {
    throw new Error("The uploaded file is empty.");
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error("File is too large (max 15 MB).");
  }

  const buffer = await file.arrayBuffer();
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: "array", raw: false });
  } catch (err) {
    throw new Error("Unable to parse spreadsheet. Please check that the file is not corrupted.");
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error("No worksheets found in the uploaded file.");
  }

  const sheets = {};
  const validSheetNames = [];

  workbook.SheetNames.forEach((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    // Find first non-empty row as headers
    const headerRowIdx = matrix.findIndex(
      (row) => Array.isArray(row) && row.some((cell) => String(cell ?? "").trim() !== "")
    );
    if (headerRowIdx < 0) return;

    const rawHeaders = matrix[headerRowIdx].map((h, idx) => {
      const text = String(h ?? "").trim();
      return text || `Column ${idx + 1}`;
    });

    const dataRows = [];
    for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
      const row = matrix[r] || [];
      const hasAnyValue = row.some((cell) => String(cell ?? "").trim() !== "");
      if (!hasAnyValue) continue;
      dataRows.push({
        excelRow: r + 1,
        cells: rawHeaders.map((_, cIdx) => String(row[cIdx] ?? "").trim())
      });
    }

    if (rawHeaders.length > 0) {
      validSheetNames.push(sheetName);
      sheets[sheetName] = {
        headers: rawHeaders,
        rows: dataRows,
        rawMatrix: matrix,
        merges: Array.isArray(sheet["!merges"]) ? sheet["!merges"] : []
      };
    }
  });

  if (validSheetNames.length === 0) {
    throw new Error("The spreadsheet contains no readable header or data rows.");
  }

  return {
    fileName: file.name,
    sheetNames: validSheetNames,
    sheets
  };
}

export function detectStudentColumnMapping(headers) {
  const findCol = (patterns) => {
    const lowerHeaders = headers.map((h) => h.toLowerCase().trim());
    for (const pattern of patterns) {
      const exactIdx = lowerHeaders.findIndex((h) => h === pattern);
      if (exactIdx >= 0) return exactIdx;
    }
    for (const pattern of patterns) {
      const partIdx = lowerHeaders.findIndex((h) => h.includes(pattern));
      if (partIdx >= 0) return partIdx;
    }
    return -1;
  };

  return {
    rollCol: findCol([
      "roll number",
      "roll no",
      "rollno",
      "roll",
      "registerno",
      "register no",
      "regdno",
      "regd no",
      "reg no",
      "registration",
      "htno",
      "hallticket",
      "student id"
    ]),
    nameCol: findCol(["student name", "full name", "name", "student"]),
    sectionCol: findCol(["section", "sec", "class", "batch", "branch"])
  };
}

export function validateStudentImportRows({
  rows,
  mapping,
  defaultSection = "",
  existingStudents = [],
  mode = "",
  targetSection = ""
}) {
  const existingByRoll = new Map(
    existingStudents.map((s) => [String(s.roll).trim().toUpperCase(), s])
  );
  const firstSeenRowByRoll = new Map();

  const evaluated = rows.map((row) => {
    const rollRaw = mapping.rollCol >= 0 ? row.cells[mapping.rollCol] : "";
    const nameRaw = mapping.nameCol >= 0 ? row.cells[mapping.nameCol] : "";
    const sectionRaw = mapping.sectionCol >= 0 ? row.cells[mapping.sectionCol] : "";

    const roll = String(rollRaw || "").trim().toUpperCase();
    const name = String(nameRaw || "").trim().replace(/\s+/g, " ");
    const resolvedSection = String(sectionRaw || defaultSection || "").trim().replace(/\s+/g, " ");

    const errors = [];

    if (!roll) {
      errors.push("Missing roll number");
    } else if (roll.length < 2) {
      errors.push("Roll number is too short");
    } else if (/\s{2,}/.test(roll)) {
      errors.push("Roll number contains invalid spacing");
    }

    if (!name) {
      errors.push("Missing student name");
    }

    if (!resolvedSection) {
      errors.push("Missing section (map a Section column or set Default Section)");
    }

    let isDuplicateInFile = false;
    if (roll) {
      if (firstSeenRowByRoll.has(roll)) {
        isDuplicateInFile = true;
        errors.push(`Duplicate roll number in file (first at row ${firstSeenRowByRoll.get(roll)})`);
      } else {
        firstSeenRowByRoll.set(roll, row.excelRow);
      }
    }

    const existingRecord = roll ? existingByRoll.get(roll) : null;
    let conflictWarning = "";

    if (errors.length === 0 && existingRecord && mode === "replace") {
      const existingSecLower = String(existingRecord.section || "").toLowerCase();
      if (targetSection === "MATCHING_SECTIONS") {
        // OK if existing record is in one of the sections being replaced, handled below
      } else if (
        targetSection &&
        targetSection !== "ALL" &&
        existingSecLower !== targetSection.toLowerCase()
      ) {
        conflictWarning = `Roll exists in "${existingRecord.section}" (will not be replaced by "${targetSection}")`;
        errors.push(conflictWarning);
      }
    }

    let status = "new";
    if (errors.length > 0) {
      status = isDuplicateInFile ? "duplicate" : "invalid";
    } else if (existingRecord) {
      status = mode === "replace" ? "replace" : "update";
    }

    return {
      excelRow: row.excelRow,
      roll,
      name: name.toUpperCase(),
      section: resolvedSection,
      errors,
      status,
      existingSection: existingRecord?.section || ""
    };
  });

  // Extra check for MATCHING_SECTIONS replace mode against untouched sections
  if (mode === "replace" && targetSection === "MATCHING_SECTIONS") {
    const incomingSections = new Set(
      evaluated.filter((r) => r.errors.length === 0).map((r) => r.section.toLowerCase())
    );
    evaluated.forEach((row) => {
      if (row.errors.length === 0 && row.existingSection) {
        if (!incomingSections.has(row.existingSection.toLowerCase())) {
          row.errors.push(
            `Roll exists in untouched section "${row.existingSection}"`
          );
          row.status = "invalid";
        }
      }
    });
  }

  const validRows = evaluated.filter((r) => r.errors.length === 0);
  const invalidRows = evaluated.filter((r) => r.errors.length > 0);
  const duplicateCount = evaluated.filter((r) => r.status === "duplicate").length;

  return {
    evaluated,
    validRows,
    invalidRows,
    duplicateCount
  };
}

export function detectTimetableColumnMapping(headers) {
  const findCol = (patterns) => {
    const lowerHeaders = headers.map((h) => h.toLowerCase().trim());
    for (const pattern of patterns) {
      const exactIdx = lowerHeaders.findIndex((h) => h === pattern);
      if (exactIdx >= 0) return exactIdx;
    }
    for (const pattern of patterns) {
      const partIdx = lowerHeaders.findIndex((h) => h.includes(pattern));
      if (partIdx >= 0) return partIdx;
    }
    return -1;
  };

  return {
    dayCol: findCol(["day", "weekday"]),
    timeCol: findCol(["time slot", "time", "timing", "slot"]),
    startTimeCol: findCol(["start time", "start", "from"]),
    endTimeCol: findCol(["end time", "end", "to"]),
    subjectCol: findCol(["subject", "course", "class"]),
    sectionCol: findCol(["section", "sec", "batch"]),
    roomCol: findCol(["classroom", "room", "hall", "lab"]),
    facultyCol: findCol(["faculty", "teacher", "instructor"]),
    phoneCol: findCol(["phone", "whatsapp", "mobile", "contact"])
  };
}

export function validateTimetableImportRows({ rows, mapping, defaultSection = "" }) {
  const seenValid = [];

  const evaluated = rows.map((row) => {
    const get = (idx) => (idx >= 0 ? String(row.cells[idx] ?? "").trim() : "");
    const day = normalizeDayName(get(mapping.dayCol));

    let startTime = normalizeTimeValue(get(mapping.startTimeCol));
    let endTime = normalizeTimeValue(get(mapping.endTimeCol));

    if ((!startTime || !endTime) && mapping.timeCol >= 0) {
      const parsedRange = parseTimeRangeString(get(mapping.timeCol));
      startTime = startTime || parsedRange.startTime;
      endTime = endTime || parsedRange.endTime;
    }

    const subject = stripSubjectSessionType(get(mapping.subjectCol));
    const section = (get(mapping.sectionCol) || defaultSection).replace(/\s+/g, " ");
    const classroom = get(mapping.roomCol).replace(/\s+/g, " ");
    const faculty = get(mapping.facultyCol).replace(/\s+/g, " ");
    const facultyPhone = get(mapping.phoneCol);

    const errors = [];
    if (!day) errors.push("Invalid or missing day (Monday–Saturday)");
    if (!startTime || !endTime) {
      errors.push("Invalid or missing time range (e.g. 09:00-10:00)");
    } else if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
      errors.push("End time must be after start time");
    }
    if (!subject) errors.push("Missing subject");
    if (!section) errors.push("Missing section");
    if (!classroom) errors.push("Missing classroom/room");

    if (errors.length === 0) {
      const candStart = timeToMinutes(startTime);
      const candEnd = timeToMinutes(endTime);
      const conflict = seenValid.find(
        (ex) =>
          ex.day === day &&
          ex.section.toLowerCase() === section.toLowerCase() &&
          candStart < timeToMinutes(ex.endTime) &&
          candEnd > timeToMinutes(ex.startTime)
      );
      if (conflict) {
        errors.push(
          `Overlaps with row ${conflict.excelRow} (${conflict.subject} ${conflict.startTime}–${conflict.endTime})`
        );
      }
    }

    const entry = {
      excelRow: row.excelRow,
      day: day || get(mapping.dayCol),
      startTime: startTime || "",
      endTime: endTime || "",
      subject,
      section,
      classroom,
      faculty,
      facultyPhone,
      color: getSubjectColor(subject),
      errors,
      status: errors.length > 0 ? "invalid" : "valid"
    };

    if (errors.length === 0) {
      seenValid.push(entry);
    }

    return entry;
  });

  return {
    evaluated,
    validRows: evaluated.filter((r) => r.errors.length === 0),
    invalidRows: evaluated.filter((r) => r.errors.length > 0)
  };
}

/**
 * Automatically detects and parses a Weekly Grid Timetable Excel sheet
 * (rows = Monday..Saturday with optional Room sub-rows, columns = time ranges,
 * supporting horizontally & vertically merged cells and 12h school-day times).
 */
export function detectAndParseGridTimetable(sheetData, overrideSection = "") {
  const matrix = sheetData?.rawMatrix;
  if (!Array.isArray(matrix) || matrix.length < 3) {
    return { isGrid: false };
  }

  const merges = Array.isArray(sheetData.merges) ? sheetData.merges : [];
  const mergeMap = new Map();
  merges.forEach((m) => {
    for (let r = m.s.r; r <= m.e.r; r += 1) {
      for (let c = m.s.c; c <= m.e.c; c += 1) {
        mergeMap.set(`${r},${c}`, m);
      }
    }
  });

  const getOrigin = (r, c) => mergeMap.get(`${r},${c}`) || { s: { r, c }, e: { r, c } };
  const getText = (r, c) => {
    const origin = getOrigin(r, c);
    return String(matrix[origin.s.r]?.[origin.s.c] ?? "")
      .replace(/\s+/g, " ")
      .trim();
  };

  // 1. Find the time-slot header row (pick the last consecutive header row if duplicated)
  let headerRowIdx = -1;
  const maxHeaderScan = Math.min(12, matrix.length);
  for (let r = 0; r < maxHeaderScan; r += 1) {
    const row = matrix[r] || [];
    let timeColCount = 0;
    let prevEnd = 0;
    for (let c = 0; c < row.length; c += 1) {
      const parsed = parseTimeRangeString(row[c], prevEnd);
      if (parsed.startTime && parsed.endTime) {
        timeColCount += 1;
        prevEnd = timeToMinutes(parsed.endTime);
      }
    }
    if (timeColCount >= 2) {
      headerRowIdx = r;
    } else if (headerRowIdx >= 0) {
      break;
    }
  }

  if (headerRowIdx < 0) {
    return { isGrid: false };
  }

  // 2. Build ordered time columns from headerRowIdx
  const headerRow = matrix[headerRowIdx] || [];
  const timeColumns = [];
  const timeColByIdx = {};
  let prevEndMins = 0;

  for (let c = 0; c < headerRow.length; c += 1) {
    const parsed = parseTimeRangeString(headerRow[c], prevEndMins);
    if (parsed.startTime && parsed.endTime && timeToMinutes(parsed.startTime) < timeToMinutes(parsed.endTime)) {
      const info = { colIdx: c, startTime: parsed.startTime, endTime: parsed.endTime };
      timeColumns.push(info);
      timeColByIdx[c] = info;
      prevEndMins = timeToMinutes(parsed.endTime);
    }
  }

  if (timeColumns.length < 2) {
    return { isGrid: false };
  }

  // 3. Determine Day column
  let dayColIdx = headerRow.findIndex((cell) => /^(day|weekday)$/i.test(String(cell || "").trim()));
  if (dayColIdx < 0) {
    let bestCol = -1;
    let bestHits = 0;
    const colCount = Math.max(...matrix.map((row) => row.length));
    for (let c = 0; c < colCount; c += 1) {
      if (timeColByIdx[c]) continue;
      let hits = 0;
      for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
        if (normalizeDayName(matrix[r]?.[c])) hits += 1;
      }
      if (hits > bestHits) {
        bestHits = hits;
        bestCol = c;
      }
    }
    dayColIdx = bestCol;
  }

  if (dayColIdx < 0) {
    return { isGrid: false };
  }

  // 4. Auto-detect Section name from banner rows above headerRowIdx
  let detectedSection = "";
  for (let r = 0; r < headerRowIdx; r += 1) {
    const row = matrix[r] || [];
    for (let c = 0; c < row.length; c += 1) {
      const txt = String(row[c] ?? "").replace(/\s+/g, " ").trim();
      if (!txt) continue;
      const secTimetableMatch = txt.match(/section\s*timetable\s*[—–\-:]+\s*(.+)$/i);
      if (secTimetableMatch?.[1]) {
        detectedSection = secTimetableMatch[1].trim();
        break;
      }
      const secMatch = txt.match(/section\s*[—–\-:]+\s*(.+)$/i);
      if (secMatch?.[1]) {
        detectedSection = secMatch[1].trim();
        break;
      }
    }
    if (detectedSection) break;
  }

  const finalSection = String(overrideSection || detectedSection || "Section 1").trim();

  // 5. Parse Monday–Saturday blocks
  const entries = [];
  let r = headerRowIdx + 1;

  while (r < matrix.length) {
    const dayRaw = getText(r, dayColIdx);
    const day = normalizeDayName(dayRaw);
    if (!day) {
      r += 1;
      continue;
    }

    const dayOrigin = getOrigin(r, dayColIdx);
    let dayEndRow = dayOrigin.e.r > r ? dayOrigin.e.r : r;

    // If Day cell wasn't merged vertically, still check if next row is a Room sub-row
    if (dayEndRow === r && r + 1 < matrix.length) {
      const nextDayText = getText(r + 1, dayColIdx);
      const nextRowHasRoom = timeColumns.some((tc) =>
        /\broom\s*[:\-]/i.test(String(matrix[r + 1]?.[tc.colIdx] ?? ""))
      );
      if (!nextDayText && nextRowHasRoom) {
        dayEndRow = r + 1;
      }
    }

    const visitedCols = new Set();

    for (const tc of timeColumns) {
      const c = tc.colIdx;
      if (visitedCols.has(c)) continue;

      const cellOrigin = getOrigin(r, c);
      const startCol = Math.max(c, cellOrigin.s.c);
      const endCol = cellOrigin.e.c;

      for (let vc = startCol; vc <= endCol; vc += 1) {
        visitedCols.add(vc);
      }

      const startSlot = timeColByIdx[startCol] || tc;
      let endSlot = tc;
      for (let ec = endCol; ec >= startCol; ec -= 1) {
        if (timeColByIdx[ec]) {
          endSlot = timeColByIdx[ec];
          break;
        }
      }

      const startTime = startSlot.startTime;
      const endTime = endSlot.endTime;

      let rawSubject = getText(cellOrigin.s.r, cellOrigin.s.c);
      if (!rawSubject) continue;

      // Skip Break / Lunch / Recess blocks
      if (/^(break|lunch(\s*break)?|tea(\s*break)?|recess)$/i.test(rawSubject)) {
        continue;
      }

      let extractedRoom = "";
      const inlineRoomMatch = rawSubject.match(/\broom\s*[:\-]?\s*([A-Za-z0-9\-_/]+)\s*$/i);
      if (inlineRoomMatch) {
        extractedRoom = inlineRoomMatch[1].trim();
        rawSubject = rawSubject.slice(0, inlineRoomMatch.index).trim();
      }

      // Check Room / continuation sub-row(s) inside this day block
      for (let sr = r + 1; sr <= dayEndRow; sr += 1) {
        const subOrigin = getOrigin(sr, c);
        if (subOrigin.s.r <= cellOrigin.e.r) continue;
        const subText = getText(subOrigin.s.r, subOrigin.s.c);
        if (!subText) continue;

        const subRoomMatch = subText.match(/^room\s*[:\-]?\s*(.+)$/i);
        if (subRoomMatch) {
          extractedRoom = subRoomMatch[1].trim();
        } else if (!extractedRoom && /^[A-Za-z]{0,4}[- ]?\d{2,4}[A-Za-z]?$/.test(subText)) {
          extractedRoom = subText;
        } else if (subText && !/^break$/i.test(subText)) {
          rawSubject = `${rawSubject} ${subText}`.trim();
        }
      }

      rawSubject = stripSubjectSessionType(rawSubject);
      if (!rawSubject) continue;

      entries.push({
        excelRow: r + 1,
        day,
        startTime,
        endTime,
        subject: rawSubject,
        section: finalSection,
        classroom: extractedRoom || "Classroom",
        faculty: "",
        facultyPhone: "",
        color: getSubjectColor(rawSubject),
        errors: [],
        status: "valid"
      });
    }

    r = dayEndRow + 1;
  }

  return {
    isGrid: true,
    detectedSection,
    headerRowNumber: headerRowIdx + 1,
    timeSlotsCount: timeColumns.length,
    evaluated: entries,
    validRows: entries,
    invalidRows: []
  };
}

export function exportStudentsToSpreadsheet(students, filename, format = "xlsx") {
  const rows = students.map((s, idx) => ({
    "S.No": idx + 1,
    "Roll Number": s.roll,
    "Student Name": s.name,
    Section: s.section || ""
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet["!cols"] = [{ wch: 8 }, { wch: 18 }, { wch: 30 }, { wch: 16 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Students");

  const finalName = filename.endsWith(`.${format}`) ? filename : `${filename}.${format}`;
  if (format === "csv") {
    XLSX.writeFile(workbook, finalName, { bookType: "csv" });
  } else {
    XLSX.writeFile(workbook, finalName);
  }
}

export function exportTimetableToSpreadsheet(entries, filename = "Faculty_Timetable.xlsx") {
  const workbook = XLSX.utils.book_new();

  // Sheet 1: Weekly Grid
  const uniqueSlots = Array.from(
    new Set(entries.map((e) => `${e.startTime}-${e.endTime}`))
  ).sort((a, b) => {
    const [aStart] = a.split("-");
    const [bStart] = b.split("-");
    return timeToMinutes(aStart) - timeToMinutes(bStart);
  });

  const gridRows = VALID_DAYS.map((day) => {
    const rowObj = { Day: day };
    uniqueSlots.forEach((slot) => {
      const [sTime, eTime] = slot.split("-");
      const matches = entries.filter(
        (e) => e.day === day && e.startTime === sTime && e.endTime === eTime
      );
      rowObj[`${sTime}–${eTime}`] = matches
        .map((m) => `${m.subject} (${m.section}, Room ${m.classroom})`)
        .join(" | ");
    });
    return rowObj;
  });

  const gridSheet = XLSX.utils.json_to_sheet(gridRows);
  gridSheet["!cols"] = [{ wch: 14 }, ...uniqueSlots.map(() => ({ wch: 32 }))];
  XLSX.utils.book_append_sheet(workbook, gridSheet, "Weekly Grid");

  // Sheet 2: Detailed Schedule
  const flatRows = entries.map((e, idx) => ({
    "S.No": idx + 1,
    Day: e.day,
    "Start Time": e.startTime,
    "End Time": e.endTime,
    Time: `${e.startTime}-${e.endTime}`,
    Subject: e.subject,
    Section: e.section,
    Room: e.classroom,
    Faculty: e.faculty || "",
    "Faculty Phone": e.facultyPhone || ""
  }));

  const flatSheet = XLSX.utils.json_to_sheet(flatRows);
  flatSheet["!cols"] = [
    { wch: 8 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 28 },
    { wch: 14 },
    { wch: 12 },
    { wch: 24 },
    { wch: 16 }
  ];
  XLSX.utils.book_append_sheet(workbook, flatSheet, "Timetable Entries");

  XLSX.writeFile(workbook, filename);
}

export function exportHistoryToSpreadsheet(sessions, filename = "Attendance_History.xlsx") {
  const workbook = XLSX.utils.book_new();

  const summaryRows = sessions.map((s, idx) => ({
    "S.No": idx + 1,
    Date: s.date,
    "Period / Time": s.startTime && s.endTime ? `${s.startTime}–${s.endTime}` : s.period || "",
    Subject: s.subject || "",
    Section: s.section || "",
    Classroom: s.classroom || "",
    Faculty: s.facultyName || "",
    Total: s.total || 0,
    Present: s.presentCount || 0,
    Absent: s.absentCount || 0,
    "Attendance %": `${s.percentage || "0.0"}%`,
    "Absent Roll Numbers": Array.isArray(s.absentRolls)
      ? s.absentRolls.map((r) => r.roll || r).join(", ")
      : ""
  }));

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet["!cols"] = [
    { wch: 7 },
    { wch: 13 },
    { wch: 16 },
    { wch: 28 },
    { wch: 14 },
    { wch: 12 },
    { wch: 22 },
    { wch: 8 },
    { wch: 9 },
    { wch: 9 },
    { wch: 14 },
    { wch: 45 }
  ];
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Attendance Summary");

  const absenteeRows = [];
  sessions.forEach((s) => {
    const absentees = Array.isArray(s.absentRolls) ? s.absentRolls : [];
    absentees.forEach((student) => {
      absenteeRows.push({
        Date: s.date,
        "Period / Time": s.startTime && s.endTime ? `${s.startTime}–${s.endTime}` : s.period || "",
        Subject: s.subject || "",
        Section: s.section || "",
        "Roll Number": student.roll || student,
        "Student Name": student.name || "",
        Status: "Absent"
      });
    });
  });

  const absSheet = XLSX.utils.json_to_sheet(
    absenteeRows.length > 0
      ? absenteeRows
      : [{ Info: "No absentees recorded across selected sessions" }]
  );
  absSheet["!cols"] = [
    { wch: 13 },
    { wch: 16 },
    { wch: 26 },
    { wch: 14 },
    { wch: 16 },
    { wch: 26 },
    { wch: 10 }
  ];
  XLSX.utils.book_append_sheet(workbook, absSheet, "Absentee Details");

  XLSX.writeFile(workbook, filename);
}

export function downloadStudentImportTemplate() {
  const sample = [
    { "S.No": 1, "Roll Number": "241FA04001", "Student Name": "Student 1", Section: "CSE-A" },
    { "S.No": 2, "Roll Number": "241FA04002", "Student Name": "Student 2", Section: "CSE-A" },
    { "S.No": 3, "Roll Number": "241FA04003", "Student Name": "Student 3", Section: "CSE-A" }
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  ws["!cols"] = [{ wch: 8 }, { wch: 18 }, { wch: 24 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Students");
  XLSX.writeFile(wb, "Student_Import_Template.xlsx");
}

export function downloadTimetableImportTemplate() {
  const sample = [
    { Day: "Monday", Time: "09:00-10:00", Subject: "Computer Networks", Section: "CSE-A", Room: "301", Faculty: "Dr. J. Vijitha" },
    { Day: "Monday", Time: "10:00-11:00", Subject: "DBMS", Section: "CSE-B", Room: "302", Faculty: "Dr. P. Siva Prasad" },
    { Day: "Tuesday", Time: "09:00-10:00", Subject: "Operating Systems", Section: "CSE-A", Room: "301", Faculty: "Mr. Kalyan Babu" }
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  ws["!cols"] = [{ wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 12 }, { wch: 10 }, { wch: 20 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Timetable");
  XLSX.writeFile(wb, "Timetable_Import_Template.xlsx");
}

export function downloadJsonBackup(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
