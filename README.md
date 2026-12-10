# 🎓 Faculty Attendance Portal (Installable Web & Desktop App)

A modern, customizable **Faculty Attendance, Timetable, Sections & Student Management Portal** built with React, Vite, Express, and SheetJS (`xlsx`).

Every visitor starts with a **clean empty setup screen** and stores their own sections, students, timetable, and attendance history privately on their own device.

---

## 💻 Install as a Desktop App (App-Like Experience)

> **Note:** GitHub only displays the repository files and this guide. To install it as a Desktop App, open the **live hosted site** in **Google Chrome** or **Microsoft Edge**:

### Option A: Publish Live with GitHub Pages (Included Workflow)
1. In this GitHub repository, open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Wait ~1 minute for the **Deploy Attendance Portal to GitHub Pages** workflow to finish, then open:
   **`https://abidbaig-06.github.io/Attendance-Porta/`**
4. In Chrome or Edge, click the **Install** icon in the address bar (or click **`⬇️ Install App`** in the portal header) to add it to your Desktop / Start Menu as a standalone app.

### Option B: Deploy Live with Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and import `Abidbaig-06/Attendance-Porta`.
2. Click **Deploy** (`vercel.json` is pre-configured).
3. Open your live `.vercel.app` URL in Chrome or Edge and click **Install App** in the address bar or header.

---

## ✨ Key Features

- **3-Step First-Time Setup Entry Page**:
  1. Add your **Section Number**
  2. Upload your **Students Excel Sheet** (`.xlsx`, `.xls`, `.csv`)
  3. Upload your **Timetable Excel Sheet** (auto-detects weekly grid schedules & flat sheets, strips `(P)/(L)/(T)` markers)
- **Sections Management**: Add multiple sections, upload student/timetable sheets per section, or delete sections cleanly (deleting the last section resets to the Entry Page).
- **Attendance Dashboard**: 6-column Matrix, Cards, and Table views with Period-synced subject selection, Rapid Key-In Absent dialog, Donut attendance analytics, WhatsApp formatted report sharing, and Excel/CSV export.
- **Attendance History**: Preserved historical session snapshots, Excel export, and Clear History option.
- **Offline & Local Persistence**: Uses local browser storage (`localStorage` + Service Worker PWA cache) when hosted live or installed as a desktop app, and syncs with the Express JSON backend (`server/data/*.json`) when run locally.

---

## 🛠️ Run Locally on Your Computer

```bash
# 1. Install dependencies
npm install

# 2. Run both Express backend (port 5000) and Vite frontend (port 3000)
npm run dev

# 3. Build for production
npm run build
```
