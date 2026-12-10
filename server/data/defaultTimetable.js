/**
 * Default seed timetable entries derived from the initial Section 1 schedule.
 * Only used to seed server/data/timetable.json when the file does not exist yet.
 */

const PERIOD_TIMES = {
  "1": { startTime: "08:15", endTime: "09:05" },
  "2": { startTime: "09:05", endTime: "09:55" },
  "3": { startTime: "09:55", endTime: "10:45" },
  "4": { startTime: "11:00", endTime: "11:50" },
  "5": { startTime: "11:50", endTime: "12:40" },
  "6": { startTime: "13:30", endTime: "14:20" },
  "7": { startTime: "14:20", endTime: "15:10" },
  "8": { startTime: "15:10", endTime: "16:00" }
};

const SUBJECT_COLORS = {
  ML: "#2563eb",
  CN: "#059669",
  MFEF: "#7c3aed",
  OT: "#d97706",
  CE: "#0891b2",
  PC_LAB: "#4f46e5",
  CC: "#ea580c",
  TRAINING: "#dc2626",
  NPTEL: "#475569"
};

const RAW_SCHEDULE = {
  Monday: {
    "1": { subject: "TRAINING-(N-415)", subjectKey: "TRAINING", room: "N-415", faculty: "MR. MUBARAK", phone: "+919490467919" },
    "2": { subject: "TRAINING-(N-415)", subjectKey: "TRAINING", room: "N-415", faculty: "MR. MUBARAK", phone: "+919490467919" },
    "3": { subject: "OT (L)-(N-415)", subjectKey: "OT", room: "N-415", faculty: "DR. M. PADMA DEVI", phone: "+919502227314" },
    "4": { subject: "CC", subjectKey: "CC", room: "N-407", faculty: "Patan Hashmi", phone: "+919490467919" },
    "5": { subject: "ML (L)", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "6": { subject: "CN (P)-(N-412)", subjectKey: "CN", room: "N-412", faculty: "Dr. J. Vijitha Ananthi", phone: "+919790628946" },
    "7": { subject: "CN (P)-(N-412)", subjectKey: "CN", room: "N-412", faculty: "Dr. J. Vijitha Ananthi", phone: "+919790628946" },
    "8": { subject: "EXPERIENTIAL LEARNING / PROJECT", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" }
  },
  Tuesday: {
    "1": { subject: "TRAINING-(N-415)", subjectKey: "TRAINING", room: "N-415", faculty: "MR. MUBARAK", phone: "+919490467919" },
    "2": { subject: "TRAINING-(N-415)", subjectKey: "TRAINING", room: "N-415", faculty: "MR. MUBARAK", phone: "+919490467919" },
    "3": { subject: "MFEF (T)(N-415)", subjectKey: "MFEF", room: "N-415", faculty: "Mr Kalyan Babu", phone: "+919347389313" },
    "4": { subject: "CN (T)", subjectKey: "CN", room: "N-407", faculty: "Dr. J. Vijitha Ananthi", phone: "+919790628946" },
    "5": { subject: "SELF STUDY", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "6": { subject: "OT (T)[N-301]", subjectKey: "OT", room: "N-301", faculty: "DR. M. PADMA DEVI", phone: "+919502227314" },
    "7": { subject: "OT (T)[N-301]", subjectKey: "OT", room: "N-301", faculty: "DR. M. PADMA DEVI", phone: "+919502227314" },
    "8": { subject: "FREE", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" }
  },
  Wednesday: {
    "1": { subject: "OT (L)", subjectKey: "OT", room: "N-407", faculty: "DR. M. PADMA DEVI", phone: "+919502227314" },
    "2": { subject: "MFEF (P)-(N-406)", subjectKey: "MFEF", room: "N-406", faculty: "Mr Kalyan Babu", phone: "+919347389313" },
    "3": { subject: "MFEF (P)-(N-406)", subjectKey: "MFEF", room: "N-406", faculty: "Mr Kalyan Babu", phone: "+919347389313" },
    "4": { subject: "ML (L)", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "5": { subject: "CC", subjectKey: "CC", room: "N-407", faculty: "Harshini Priyanka", phone: "+919490467919" },
    "6": { subject: "LIB (Library)", subjectKey: "ML", room: "LIB", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "7": { subject: "MINORS", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "8": { subject: "FREE", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" }
  },
  Thursday: {
    "1": { subject: "PC LAB", subjectKey: "PC_LAB", room: "PC-LAB", faculty: "Dr. P. Vijayababu", phone: "+919985333934" },
    "2": { subject: "PC LAB", subjectKey: "PC_LAB", room: "PC-LAB", faculty: "Dr. P. Vijayababu", phone: "+919985333934" },
    "3": { subject: "CN (L)", subjectKey: "CN", room: "N-407", faculty: "Dr. J. Vijitha Ananthi", phone: "+919790628946" },
    "4": { subject: "ML", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "5": { subject: "ML", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "6": { subject: "MFEF (T)", subjectKey: "MFEF", room: "N-407", faculty: "Mr Kalyan Babu", phone: "+919347389313" },
    "7": { subject: "MINORS", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "8": { subject: "FREE", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" }
  },
  Friday: {
    "1": { subject: "TRAINING-(N-415)", subjectKey: "TRAINING", room: "N-415", faculty: "MR. MUBARAK", phone: "+919490467919" },
    "2": { subject: "TRAINING-(N-415)", subjectKey: "TRAINING", room: "N-415", faculty: "MR. MUBARAK", phone: "+919490467919" },
    "3": { subject: "MFEF (L)(N-415)", subjectKey: "MFEF", room: "N-415", faculty: "Mr Kalyan Babu", phone: "+919347389313" },
    "4": { subject: "CE (T)", subjectKey: "CE", room: "N-407", faculty: "Ms. Neeli Sarvani", phone: "+918790776273" },
    "5": { subject: "SELF STUDY", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "6": { subject: "CC", subjectKey: "CC", room: "N-407", faculty: "Sk Sai Hussen", phone: "+919490467919" },
    "7": { subject: "COUN (Counselling)", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "8": { subject: "EXPERIENTIAL LEARNING / PROJECT", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" }
  },
  Saturday: {
    "1": { subject: "ML (P)[N-411]", subjectKey: "ML", room: "N-411", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "2": { subject: "ML (P)[N-411]", subjectKey: "ML", room: "N-411", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" },
    "3": { subject: "CN[N-411]", subjectKey: "CN", room: "N-411", faculty: "Dr. J. Vijitha Ananthi", phone: "+919790628946" },
    "4": { subject: "NPTEL", subjectKey: "NPTEL", room: "N-407", faculty: "M. Phanindra Chowdary", phone: "+919701927457" },
    "5": { subject: "NPTEL", subjectKey: "NPTEL", room: "N-407", faculty: "M. Phanindra Chowdary", phone: "+919701927457" },
    "6": { subject: "CC", subjectKey: "CC", room: "N-407", faculty: "Sk Sai Hussen", phone: "+919490467919" },
    "7": { subject: "MFEF (L)", subjectKey: "MFEF", room: "N-407", faculty: "Mr Kalyan Babu", phone: "+919347389313" },
    "8": { subject: "FREE", subjectKey: "ML", room: "N-407", faculty: "Dr. P. Siva Prasad", phone: "+919000443503" }
  }
};

export function buildDefaultTimetable() {
  const entries = [];
  for (const [day, slots] of Object.entries(RAW_SCHEDULE)) {
    for (const [period, info] of Object.entries(slots)) {
      const times = PERIOD_TIMES[period];
      entries.push({
        id: `tt_${day.toLowerCase()}_p${period}`,
        day,
        period,
        startTime: times.startTime,
        endTime: times.endTime,
        subject: info.subject,
        subjectKey: info.subjectKey,
        section: "CSE - Sec 1",
        classroom: info.room,
        faculty: info.faculty,
        facultyPhone: info.phone,
        color: SUBJECT_COLORS[info.subjectKey] || "#2563eb"
      });
    }
  }
  return entries;
}
