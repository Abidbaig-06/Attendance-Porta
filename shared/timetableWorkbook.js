import * as XLSX from "xlsx";

export const DEFAULT_SHAREPOINT_TIMETABLE_URL =
  "https://vignanuniversityorg-my.sharepoint.com/:x:/g/personal/ukn_cse_vignan_ac_in/IQDAmp89X7j7Say6ZKgyZruQASJ1MF7iiFc5TgD5FKNsMHI?rtime=6F6T6gBa30g";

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

export function pickSubjectColor(subject, explicitColor) {
  if (explicitColor && /^#[0-9A-Fa-f]{6}$/.test(explicitColor)) return explicitColor;
  const str = String(subject || "");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_PALETTE[hash % SUBJECT_PALETTE.length];
}

export function normalizeDayName(day) {
  const clean = String(day || "").trim().toLowerCase().replace(/\.$/, "");
  if (!clean) return null;
  const map = {
    mon: "Monday",
    monday: "Monday",
    tue: "Tuesday",
    tues: "Tuesday",
    tuesday: "Tuesday",
    wed: "Wednesday",
    wednes: "Wednesday",
    wednesday: "Wednesday",
    thu: "Thursday",
    thur: "Thursday",
    thurs: "Thursday",
    thursday: "Thursday",
    fri: "Friday",
    friday: "Friday",
    sat: "Saturday",
    saturday: "Saturday"
  };
  if (map[clean]) return map[clean];
  return (
    VALID_DAYS.find(
      (valid) => valid.toLowerCase() === clean || clean.startsWith(valid.slice(0, 3).toLowerCase())
    ) || null
  );
}

export function normalizeTimeValue(timeStr) {
  if (timeStr === null || timeStr === undefined || timeStr === "") return null;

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

export function timeToMinutes(hhmm) {
  if (!hhmm || !String(hhmm).includes(":")) return null;
  const [h, m] = String(hhmm).split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function parseTimeRangeString(rangeStr, prevEndMinutes = 0) {
  const raw = String(rangeStr || "").trim();
  if (!raw) return { startTime: null, endTime: null };

  const parts = raw
    .split(/\s*(?:[-–—]+|\bto\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length !== 2) return { startTime: null, endTime: null };

  const adjustSchoolHour = (rawPart, normalized, minAfter) => {
    if (!normalized) return null;
    if (/\b(am|pm)\b/i.test(rawPart)) return normalized;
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
  const startMins = startTime ? (timeToMinutes(startTime) ?? prevEndMinutes) : prevEndMinutes;
  const endTime = adjustSchoolHour(parts[1], endBase, startMins);

  return { startTime, endTime };
}

function parsePeriodHeaderToken(val) {
  const raw = String(val || "").replace(/\s+/g, " ").trim();
  if (!raw) return null;

  const explicit = raw.match(/^(?:period|per|p|slot|hour|hr)\.?\s*[-:]?\s*(\d{1,2})$/i);
  if (explicit) return explicit[1];

  const romanMap = {
    I: "1",
    II: "2",
    III: "3",
    IV: "4",
    V: "5",
    VI: "6",
    VII: "7",
    VIII: "8",
    IX: "9",
    X: "10"
  };
  if (romanMap[raw.toUpperCase()]) return romanMap[raw.toUpperCase()];

  if (/^\d{1,2}$/.test(raw)) {
    const n = Number(raw);
    if (n >= 1 && n <= 12) return String(n);
  }

  return null;
}

function isBreakOrLunchCell(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return /^(break|short\s*break|lunch(\s*break)?|tea(\s*break)?|recess|interval)$/i.test(t);
}

function isFreeOrCancelledCell(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return /^(free(\s*(period|hour|slot))?|no\s*class(es)?|cancelled|canceled|class\s*cancelled|vacant|leisure|[-—]+)$/i.test(
    t
  );
}

function extractSectionFromBannerText(txt) {
  const clean = String(txt || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";

  const patterns = [
    /section\s*timetable\s*[—–\-:]+\s*(.+)$/i,
    /\bsection\s*[—–\-:]+\s*([A-Za-z0-9\-_/ ]+)$/i,
    /\bsec\s*[—–\-:]+\s*([A-Za-z0-9\-_/ ]+)$/i,
    /\b(?:III|II|IV|I|1|2|3|4)(?:\s*[-/]\s*|\s+)(?:CSE|IT|ECE|EEE|MECH|AIML|AIDS|CSD)?\s*[-– ]*\s*SEC(?:TION)?\s*[-–:]?\s*([A-Za-z0-9]+)\b/i
  ];

  for (const rx of patterns) {
    const m = clean.match(rx);
    if (m?.[1]) {
      return m[1].trim();
    }
  }
  return "";
}

function cleanSheetFallbackSection(sheetName) {
  const name = String(sheetName || "").trim();
  if (!name) return "";
  if (/^(sheet\s*\d+|timetable|time\s*table|schedule|master|weekly|summary)$/i.test(name)) {
    return "";
  }
  return name;
}

function normalizeHeaderKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Extracts subject-to-{subjectCode, subjectName, faculty, classroom} legend tables
 * that commonly appear below/beside college timetable grids.
 */
function extractSubjectLegendFromMatrix(matrix) {
  const legendMap = new Map();
  if (!Array.isArray(matrix)) return legendMap;

  const registerKey = (key, info) => {
    const clean = String(key || "").trim().toUpperCase();
    if (!clean || clean.length < 2) return;
    const prev = legendMap.get(clean) || {};
    legendMap.set(clean, {
      subjectCode: info.subjectCode || prev.subjectCode || "",
      subjectName: info.subjectName || prev.subjectName || "",
      faculty: info.faculty || prev.faculty || "",
      classroom: info.classroom || prev.classroom || ""
    });
  };

  for (let r = 0; r < matrix.length; r += 1) {
    const row = matrix[r] || [];
    const normRow = row.map(normalizeHeaderKey);

    const codeIdx = normRow.findIndex((h) =>
      ["course code", "subject code", "sub code", "code"].includes(h)
    );
    const subjectIdx = normRow.findIndex((h) =>
      [
        "subject",
        "subject name",
        "course name",
        "course title",
        "course",
        "short name",
        "abbr",
        "abbreviation"
      ].includes(h)
    );
    const shortIdx = normRow.findIndex(
      (h, idx) =>
        idx !== subjectIdx &&
        ["short", "short name", "abbr", "abbreviation", "acronym", "sub short"].includes(h)
    );
    const facultyIdx = normRow.findIndex((h) =>
      ["faculty", "faculty name", "teacher", "instructor", "staff", "name of the faculty"].includes(
        h
      )
    );

    if (facultyIdx < 0 && (codeIdx < 0 || subjectIdx < 0)) continue;
    if (subjectIdx < 0 && codeIdx < 0) continue;

    for (let rr = r + 1; rr < Math.min(matrix.length, r + 40); rr += 1) {
      const dataRow = matrix[rr] || [];
      const nonEmpty = dataRow.filter((v) => String(v ?? "").trim() !== "").length;
      if (nonEmpty === 0) break;

      // Stop if we hit a weekday or another grid header
      if (dataRow.some((v) => normalizeDayName(v))) break;

      const subjectCode = codeIdx >= 0 ? String(dataRow[codeIdx] ?? "").trim() : "";
      const subjectName = subjectIdx >= 0 ? String(dataRow[subjectIdx] ?? "").trim() : "";
      const shortName = shortIdx >= 0 ? String(dataRow[shortIdx] ?? "").trim() : "";
      const faculty = facultyIdx >= 0 ? String(dataRow[facultyIdx] ?? "").replace(/\s+/g, " ").trim() : "";

      if (!subjectCode && !subjectName && !shortName) continue;

      const info = { subjectCode, subjectName, faculty };
      if (subjectCode) registerKey(subjectCode, info);
      if (subjectName) registerKey(subjectName, info);
      if (shortName) registerKey(shortName, info);

      // Register acronym inside parentheses e.g. "Machine Learning (ML)"
      const parenMatch = subjectName.match(/\(([^)]+)\)/);
      if (parenMatch?.[1]) {
        registerKey(parenMatch[1].trim(), info);
      }
    }
  }

  return legendMap;
}

function lookupLegend(legendMap, subjectText, subjectCode) {
  if (!legendMap || legendMap.size === 0) return null;
  if (subjectCode) {
    const byCode = legendMap.get(String(subjectCode).trim().toUpperCase());
    if (byCode) return byCode;
  }
  const clean = String(subjectText || "")
    .replace(/\s*\(\s*[PLT]\s*\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
  if (!clean) return null;

  if (legendMap.has(clean)) return legendMap.get(clean);

  // Try matching tokens like first word or code inside subject text
  const tokens = clean.split(/[\s\-–/:()[\]]+/).filter((t) => t.length >= 2);
  for (const tok of tokens) {
    if (legendMap.has(tok)) return legendMap.get(tok);
  }
  return null;
}

function parseCellDetails(rawCellText, subLines = [], legendMap = null) {
  const combinedLines = [
    ...String(rawCellText || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
    ...subLines.map((l) => String(l || "").trim()).filter(Boolean)
  ];

  const joinedRaw = combinedLines.join(" ").replace(/\s+/g, " ").trim();
  if (!joinedRaw) return null;

  if (isBreakOrLunchCell(joinedRaw)) {
    return { skipAsBreak: true };
  }

  if (isFreeOrCancelledCell(joinedRaw)) {
    return {
      isFreePeriod: true,
      subject: /cancel/i.test(joinedRaw) ? "Cancelled" : "Free Period",
      subjectCode: "",
      faculty: "",
      classroom: ""
    };
  }

  let classroom = "";
  let faculty = "";
  let subjectCode = "";
  const subjectParts = [];

  for (const line of combinedLines) {
    let working = line;

    // Explicit room line or inline Room: N407
    const roomLineMatch = working.match(/^(?:room|rm|classroom|venue)\s*[:.\-]?\s*(.+)$/i);
    if (roomLineMatch?.[1]) {
      if (!classroom) classroom = roomLineMatch[1].trim();
      continue;
    }

    const inlineRoom = working.match(/\b(?:room|rm|venue)\s*[:.\-]?\s*([A-Za-z0-9\-_/]+)\b/i);
    if (inlineRoom?.[1]) {
      if (!classroom) classroom = inlineRoom[1].trim();
      working = (working.slice(0, inlineRoom.index) + " " + working.slice(inlineRoom.index + inlineRoom[0].length)).trim();
    }

    // Inline bracketed room like [N-301] or (N-415)
    const bracketRoom = working.match(/[\[(]\s*([A-Za-z]{1,4}[- ]?\d{2,4}[A-Za-z]?)\s*[\])]/);
    if (bracketRoom?.[1]) {
      if (!classroom) classroom = bracketRoom[1].trim();
      working = working.replace(bracketRoom[0], " ").replace(/\s+/g, " ").trim();
    }

    // Explicit faculty line or Faculty: ...
    const facLineMatch = working.match(/^(?:faculty|teacher|instructor|staff|prof)\s*[:.\-]?\s*(.+)$/i);
    if (facLineMatch?.[1]) {
      if (!faculty) faculty = facLineMatch[1].trim();
      continue;
    }

    // Honorific-prefixed faculty line (Dr. ..., Mr. ..., Ms. ..., Mrs. ..., Prof. ...)
    if (/^(?:dr|mr|ms|mrs|prof)\.?\s+[a-z]/i.test(working) && subjectParts.length > 0) {
      if (!faculty) faculty = working;
      continue;
    }

    // Explicit course code line e.g. 24CS306 or CS301
    const codeLineMatch = working.match(/^(?:code|course\s*code)\s*[:.\-]?\s*([A-Za-z0-9\-_/]+)$/i);
    if (codeLineMatch?.[1]) {
      if (!subjectCode) subjectCode = codeLineMatch[1].trim();
      continue;
    }

    if (!subjectCode) {
      const embeddedCode = working.match(/\b(\d{2}[A-Z]{2,4}\d{3,4}[A-Z]?)\b/);
      if (embeddedCode?.[1]) {
        subjectCode = embeddedCode[1];
      }
    }

    // Standalone room token on sub-row e.g. N407, 301, PC-LAB
    if (subjectParts.length > 0 && !classroom && /^[A-Za-z]{0,4}[-]?\d{2,4}[A-Za-z]?$/.test(working)) {
      classroom = working;
      continue;
    }

    if (working && !isBreakOrLunchCell(working)) {
      subjectParts.push(working);
    }
  }

  let subject = subjectParts.join(" ").replace(/\s+/g, " ").trim();
  if (!subject) {
    subject = joinedRaw;
  }

  if (isFreeOrCancelledCell(subject)) {
    return {
      isFreePeriod: true,
      subject: /cancel/i.test(subject) ? "Cancelled" : "Free Period",
      subjectCode,
      faculty,
      classroom
    };
  }

  // Enrich only from actual workbook legend if missing on cell
  const legend = lookupLegend(legendMap, subject, subjectCode);
  if (legend) {
    if (!subjectCode && legend.subjectCode) subjectCode = legend.subjectCode;
    if (!faculty && legend.faculty) faculty = legend.faculty;
    if (!classroom && legend.classroom) classroom = legend.classroom;
  }

  return {
    isFreePeriod: false,
    subject,
    subjectCode,
    faculty,
    classroom
  };
}

/**
 * Inspects a single row in a sheet matrix and checks whether it forms a time-slot
 * or period header row for a weekly grid timetable.
 */
function inspectGridHeaderRow(matrix, rowIdx) {
  const row = matrix[rowIdx] || [];
  let timeColCount = 0;
  let periodColCount = 0;
  let prevEnd = 0;

  for (let c = 0; c < row.length; c += 1) {
    const parsed = parseTimeRangeString(row[c], prevEnd);
    if (parsed.startTime && parsed.endTime && (timeToMinutes(parsed.startTime) ?? 0) < (timeToMinutes(parsed.endTime) ?? 0)) {
      timeColCount += 1;
      prevEnd = timeToMinutes(parsed.endTime) ?? prevEnd;
    } else if (parsePeriodHeaderToken(row[c])) {
      periodColCount += 1;
    }
  }

  return {
    isTimeHeader: timeColCount >= 2,
    isPeriodHeader: periodColCount >= 3,
    timeColCount,
    periodColCount
  };
}

/**
 * Parses one or more stacked weekly grid timetable blocks inside a single worksheet.
 */
function parseGridSheet(matrix, merges = [], sheetName = "", legendMap = null, overrideSection = "") {
  if (!Array.isArray(matrix) || matrix.length < 3) return [];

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
    return String(matrix[origin.s.r]?.[origin.s.c] ?? "").trim();
  };

  // Find all grid header blocks across the sheet (supports multiple sections stacked vertically)
  const headerBlocks = [];
  let scanRow = 0;
  while (scanRow < matrix.length) {
    const info = inspectGridHeaderRow(matrix, scanRow);
    if (info.isTimeHeader || info.isPeriodHeader) {
      let timeHeaderRow = info.isTimeHeader ? scanRow : -1;
      let periodHeaderRow = info.isPeriodHeader ? scanRow : -1;
      let lastHeaderRow = scanRow;

      // Consume duplicate or companion rows right below (e.g., Period row + Time row, or repeated header row)
      while (lastHeaderRow + 1 < matrix.length) {
        const nextInfo = inspectGridHeaderRow(matrix, lastHeaderRow + 1);
        if (!nextInfo.isTimeHeader && !nextInfo.isPeriodHeader) break;
        lastHeaderRow += 1;
        if (nextInfo.isTimeHeader) timeHeaderRow = lastHeaderRow;
        if (nextInfo.isPeriodHeader && periodHeaderRow < 0) periodHeaderRow = lastHeaderRow;
      }

      headerBlocks.push({
        startRow: scanRow,
        endRow: lastHeaderRow,
        timeHeaderRow,
        periodHeaderRow
      });
      scanRow = lastHeaderRow + 1;
    } else {
      scanRow += 1;
    }
  }

  if (headerBlocks.length === 0) return [];

  const allEntries = [];
  const colCount = Math.max(...matrix.map((row) => row.length), 1);

  for (let b = 0; b < headerBlocks.length; b += 1) {
    const block = headerBlocks[b];
    const nextBlockStart = b + 1 < headerBlocks.length ? headerBlocks[b + 1].startRow : matrix.length;
    const prevBlockEnd = b > 0 ? headerBlocks[b - 1].endRow + 1 : 0;

    // Build slot columns from timeHeaderRow and/or periodHeaderRow
    const primaryTimeRow = block.timeHeaderRow >= 0 ? matrix[block.timeHeaderRow] || [] : [];
    const primaryPeriodRow = block.periodHeaderRow >= 0 ? matrix[block.periodHeaderRow] || [] : [];
    const refRow = block.timeHeaderRow >= 0 ? primaryTimeRow : primaryPeriodRow;

    const slotColumns = [];
    const slotByColIdx = {};
    let prevEndMins = 0;
    let runningPeriodNum = 1;

    for (let c = 0; c < colCount; c += 1) {
      const timeCell = primaryTimeRow[c];
      const periodCell = primaryPeriodRow[c];
      const parsedTime = parseTimeRangeString(timeCell, prevEndMins);
      const hasValidTime =
        Boolean(parsedTime.startTime && parsedTime.endTime) &&
        (timeToMinutes(parsedTime.startTime) ?? 0) < (timeToMinutes(parsedTime.endTime) ?? 0);

      const explicitPeriod = parsePeriodHeaderToken(periodCell);
      const headerCellText = String(refRow[c] ?? "").trim();

      if (!hasValidTime && !explicitPeriod) continue;
      if (isBreakOrLunchCell(headerCellText) || isBreakOrLunchCell(periodCell)) continue;

      // Check if an entire column body under this header is purely BREAK / LUNCH
      let breakHits = 0;
      let classHits = 0;
      for (let r = block.endRow + 1; r < Math.min(nextBlockStart, block.endRow + 15); r += 1) {
        const val = getText(r, c);
        if (!val) continue;
        if (isBreakOrLunchCell(val)) breakHits += 1;
        else if (!normalizeDayName(val)) classHits += 1;
      }
      if (breakHits > 0 && classHits === 0) {
        if (hasValidTime) prevEndMins = timeToMinutes(parsedTime.endTime) ?? prevEndMins;
        continue;
      }

      const periodNumber = explicitPeriod || String(runningPeriodNum);
      runningPeriodNum += 1;
      if (hasValidTime) {
        prevEndMins = timeToMinutes(parsedTime.endTime) ?? prevEndMins;
      }

      const slotInfo = {
        colIdx: c,
        period: periodNumber,
        startTime: hasValidTime ? parsedTime.startTime : "",
        endTime: hasValidTime ? parsedTime.endTime : ""
      };
      slotColumns.push(slotInfo);
      slotByColIdx[c] = slotInfo;
    }

    if (slotColumns.length < 2) continue;

    // Identify Day column
    let dayColIdx = refRow.findIndex((cell) => /^(day|weekday|day\s*\/\s*period)$/i.test(String(cell || "").trim()));
    if (dayColIdx < 0) {
      let bestCol = -1;
      let bestHits = 0;
      for (let c = 0; c < colCount; c += 1) {
        if (slotByColIdx[c]) continue;
        let hits = 0;
        for (let r = block.endRow + 1; r < nextBlockStart; r += 1) {
          if (normalizeDayName(matrix[r]?.[c])) hits += 1;
        }
        if (hits > bestHits) {
          bestHits = hits;
          bestCol = c;
        }
      }
      dayColIdx = bestCol;
    }

    if (dayColIdx < 0) continue;

    // Detect Section banner above this grid block
    let detectedSection = "";
    const bannerScanStart = Math.max(prevBlockEnd, block.startRow - 6);
    for (let r = block.startRow - 1; r >= bannerScanStart; r -= 1) {
      const row = matrix[r] || [];
      for (let c = 0; c < row.length; c += 1) {
        const sec = extractSectionFromBannerText(row[c]);
        if (sec) {
          detectedSection = sec;
          break;
        }
      }
      if (detectedSection) break;
    }

    const fallbackSheetSec = cleanSheetFallbackSection(sheetName);
    const blockSection = String(overrideSection || detectedSection || fallbackSheetSec || "All Sections").trim();

    // Walk day rows between block.endRow + 1 and nextBlockStart
    let r = block.endRow + 1;
    let currentDay = null;

    while (r < nextBlockStart) {
      const dayText = getText(r, dayColIdx);
      const parsedDay = normalizeDayName(dayText);

      // Stop block early if a non-day legend table starts below the timetable
      if (!parsedDay && /course\s*code|subject\s*code|faculty\s*name/i.test(matrix[r]?.join(" ") || "")) {
        break;
      }

      if (!parsedDay) {
        r += 1;
        continue;
      }

      currentDay = parsedDay;
      const dayOrigin = getOrigin(r, dayColIdx);
      let dayEndRow = dayOrigin.e.r > r ? Math.min(dayOrigin.e.r, nextBlockStart - 1) : r;

      // Handle unmerged SAME_SUBJECT_ROWS / sub-rows until the next day row or empty separator
      if (dayEndRow === r) {
        let look = r + 1;
        while (look < nextBlockStart && look <= r + 4) {
          const nextDayCell = getText(look, dayColIdx);
          if (normalizeDayName(nextDayCell)) break;
          if (/course\s*code|subject\s*code|faculty\s*name/i.test(matrix[look]?.join(" ") || "")) break;
          const rowHasContent = slotColumns.some((sc) => getText(look, sc.colIdx) !== "");
          if (!rowHasContent) break;
          dayEndRow = look;
          look += 1;
        }
      }

      // A day block may have a single timetable row + metadata sub-rows, OR multiple distinct rows if someone stacked subjects
      const visitedCols = new Set();

      for (const sc of slotColumns) {
        const c = sc.colIdx;
        if (visitedCols.has(c)) continue;

        const cellOrigin = getOrigin(r, c);
        const startCol = Math.max(c, cellOrigin.s.c);
        const endCol = cellOrigin.e.c;

        for (let vc = startCol; vc <= endCol; vc += 1) {
          visitedCols.add(vc);
        }

        const startSlot = slotByColIdx[startCol] || sc;
        let endSlot = sc;
        for (let ec = endCol; ec >= startCol; ec -= 1) {
          if (slotByColIdx[ec]) {
            endSlot = slotByColIdx[ec];
            break;
          }
        }

        const rawMain = getText(cellOrigin.s.r, cellOrigin.s.c);
        if (!rawMain) continue;

        const subLines = [];
        for (let sr = r + 1; sr <= dayEndRow; sr += 1) {
          const subOrigin = getOrigin(sr, c);
          if (subOrigin.s.r <= cellOrigin.e.r) continue;
          const subText = getText(subOrigin.s.r, subOrigin.s.c);
          if (subText) subLines.push(subText);
        }

        const details = parseCellDetails(rawMain, subLines, legendMap);
        if (!details || details.skipAsBreak) continue;

        allEntries.push({
          id: `tt_${blockSection}_${currentDay}_p${startSlot.period}_${c}`
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, "_"),
          day: currentDay,
          period: startSlot.period,
          periodRange:
            endSlot.period && endSlot.period !== startSlot.period
              ? `${startSlot.period}–${endSlot.period}`
              : startSlot.period,
          startTime: startSlot.startTime,
          endTime: endSlot.endTime,
          subject: details.subject,
          subjectCode: details.subjectCode || "",
          faculty: details.faculty || "",
          classroom: details.classroom || "",
          section: blockSection,
          isFreePeriod: Boolean(details.isFreePeriod),
          color: details.isFreePeriod ? "#64748b" : pickSubjectColor(details.subject),
          sourceSheet: sheetName
        });
      }

      r = dayEndRow + 1;
    }
  }

  return allEntries;
}

/**
 * Parses a tabular row-per-period worksheet where headers define columns dynamically
 * (Day, Period, Start Time, End Time, Time, Subject, Subject Code, Faculty, Room, Section).
 */
function parseTabularSheet(matrix, sheetName = "", legendMap = null, overrideSection = "") {
  if (!Array.isArray(matrix) || matrix.length < 2) return [];

  let headerIdx = -1;
  let colMap = null;

  for (let r = 0; r < Math.min(15, matrix.length); r += 1) {
    const row = (matrix[r] || []).map(normalizeHeaderKey);
    const dayCol = row.findIndex((h) => ["day", "weekday", "day name"].includes(h));
    const subjectCol = row.findIndex((h) =>
      ["subject", "subject name", "course", "course name", "course title"].includes(h)
    );
    if (dayCol >= 0 && subjectCol >= 0) {
      headerIdx = r;
      colMap = {
        dayCol,
        subjectCol,
        periodCol: row.findIndex((h) => ["period", "period no", "p no", "slot", "hour"].includes(h)),
        startCol: row.findIndex((h) => ["start time", "start", "from", "from time"].includes(h)),
        endCol: row.findIndex((h) => ["end time", "end", "to", "to time"].includes(h)),
        timeRangeCol: row.findIndex((h) => ["time", "timing", "timings", "time slot"].includes(h)),
        codeCol: row.findIndex((h) => ["subject code", "course code", "sub code", "code"].includes(h)),
        facultyCol: row.findIndex((h) =>
          ["faculty", "faculty name", "teacher", "instructor", "staff"].includes(h)
        ),
        roomCol: row.findIndex((h) =>
          ["room", "room no", "classroom", "venue", "hall"].includes(h)
        ),
        sectionCol: row.findIndex((h) => ["section", "sec", "class", "batch"].includes(h))
      };
      break;
    }
  }

  if (headerIdx < 0 || !colMap) return [];

  const fallbackSec = String(
    overrideSection || cleanSheetFallbackSection(sheetName) || "All Sections"
  ).trim();
  const entries = [];
  const periodCountersByDaySection = new Map();

  for (let r = headerIdx + 1; r < matrix.length; r += 1) {
    const row = matrix[r] || [];
    const day = normalizeDayName(row[colMap.dayCol]);
    if (!day) continue;

    const rawSubject = String(row[colMap.subjectCol] ?? "").trim();
    if (!rawSubject) continue;

    const rawCode = colMap.codeCol >= 0 ? String(row[colMap.codeCol] ?? "").trim() : "";
    const rawFaculty = colMap.facultyCol >= 0 ? String(row[colMap.facultyCol] ?? "").trim() : "";
    const rawRoom = colMap.roomCol >= 0 ? String(row[colMap.roomCol] ?? "").trim() : "";
    const rawSection = colMap.sectionCol >= 0 ? String(row[colMap.sectionCol] ?? "").trim() : "";
    const rawPeriod = colMap.periodCol >= 0 ? parsePeriodHeaderToken(row[colMap.periodCol]) : null;

    let startTime = colMap.startCol >= 0 ? normalizeTimeValue(row[colMap.startCol]) || "" : "";
    let endTime = colMap.endCol >= 0 ? normalizeTimeValue(row[colMap.endCol]) || "" : "";
    if ((!startTime || !endTime) && colMap.timeRangeCol >= 0) {
      const range = parseTimeRangeString(row[colMap.timeRangeCol]);
      startTime = startTime || range.startTime || "";
      endTime = endTime || range.endTime || "";
    }

    const extraLines = [];
    if (rawFaculty) extraLines.push(`Faculty: ${rawFaculty}`);
    if (rawRoom) extraLines.push(`Room: ${rawRoom}`);
    if (rawCode) extraLines.push(`Code: ${rawCode}`);

    const details = parseCellDetails(rawSubject, extraLines, legendMap);
    if (!details || details.skipAsBreak) continue;

    const section = rawSection || fallbackSec;
    const counterKey = `${section}::${day}`;
    const nextIdx = (periodCountersByDaySection.get(counterKey) || 0) + 1;
    periodCountersByDaySection.set(counterKey, nextIdx);
    const period = rawPeriod || String(nextIdx);

    entries.push({
      id: `tt_${section}_${day}_p${period}_${r}`.toLowerCase().replace(/[^a-z0-9_]+/g, "_"),
      day,
      period,
      startTime,
      endTime,
      subject: details.subject,
      subjectCode: details.subjectCode || rawCode,
      faculty: details.faculty || rawFaculty,
      classroom: details.classroom || rawRoom,
      section,
      isFreePeriod: Boolean(details.isFreePeriod),
      color: details.isFreePeriod ? "#64748b" : pickSubjectColor(details.subject),
      sourceSheet: sheetName
    });
  }

  return entries;
}

export function sortNormalizedTimetableEntries(entries = []) {
  return [...entries].sort((a, b) => {
    const secDiff = String(a.section || "").localeCompare(String(b.section || ""), undefined, {
      numeric: true,
      sensitivity: "base"
    });
    if (secDiff !== 0) return secDiff;

    const dayDiff = VALID_DAYS.indexOf(a.day) - VALID_DAYS.indexOf(b.day);
    if (dayDiff !== 0) return dayDiff;

    const aStart = timeToMinutes(a.startTime);
    const bStart = timeToMinutes(b.startTime);
    if (aStart !== null && bStart !== null && aStart !== bStart) {
      return aStart - bStart;
    }

    const aPer = parseInt(a.period, 10);
    const bPer = parseInt(b.period, 10);
    if (Number.isFinite(aPer) && Number.isFinite(bPer) && aPer !== bPer) {
      return aPer - bPer;
    }

    return String(a.subject || "").localeCompare(String(b.subject || ""));
  });
}

/**
 * Reads an Excel workbook (Workbook instance, Buffer, Uint8Array, or ArrayBuffer)
 * and dynamically extracts all scheduled classes across all worksheets.
 */
export function parseTimetableWorkbook(input, options = {}) {
  let workbook = input;
  if (!(input && Array.isArray(input.SheetNames) && input.Sheets)) {
    const readType =
      typeof Buffer !== "undefined" && Buffer.isBuffer(input) ? "buffer" : "array";
    workbook = XLSX.read(input, { type: readType });
  }

  const sheetMatrices = workbook.SheetNames.map((name) => {
    const ws = workbook.Sheets[name];
    return {
      name,
      matrix: XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }),
      merges: ws["!merges"] || []
    };
  });

  // Collect legend/faculty mappings across every worksheet so cross-sheet course legends work too
  const combinedLegend = new Map();
  for (const sheet of sheetMatrices) {
    const sheetLegend = extractSubjectLegendFromMatrix(sheet.matrix);
    sheetLegend.forEach((info, key) => {
      const prev = combinedLegend.get(key) || {};
      combinedLegend.set(key, {
        subjectCode: info.subjectCode || prev.subjectCode || "",
        subjectName: info.subjectName || prev.subjectName || "",
        faculty: info.faculty || prev.faculty || "",
        classroom: info.classroom || prev.classroom || ""
      });
    });
  }

  const rawEntries = [];
  const sheetSummaries = [];

  for (const sheet of sheetMatrices) {
    let sheetEntries = parseGridSheet(
      sheet.matrix,
      sheet.merges,
      sheet.name,
      combinedLegend,
      options.overrideSection || ""
    );
    let format = "grid";

    if (sheetEntries.length === 0) {
      sheetEntries = parseTabularSheet(
        sheet.matrix,
        sheet.name,
        combinedLegend,
        options.overrideSection || ""
      );
      format = sheetEntries.length > 0 ? "table" : "unmatched";
    }

    if (sheetEntries.length > 0) {
      rawEntries.push(...sheetEntries);
    }

    sheetSummaries.push({
      sheetName: sheet.name,
      format,
      entriesCount: sheetEntries.length
    });
  }

  // Ensure unique IDs across sheets
  const seenIds = new Set();
  const dedupedEntries = rawEntries.map((entry, idx) => {
    let id = entry.id || `tt_${idx}`;
    if (seenIds.has(id)) {
      id = `${id}_${idx}`;
    }
    seenIds.add(id);
    return { ...entry, id };
  });

  const sorted = sortNormalizedTimetableEntries(dedupedEntries);
  const sectionsDetected = Array.from(
    new Set(sorted.map((e) => e.section).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));

  return {
    entries: sorted,
    sectionsDetected,
    sheetsScanned: workbook.SheetNames,
    sheetSummaries,
    legendCount: combinedLegend.size
  };
}
