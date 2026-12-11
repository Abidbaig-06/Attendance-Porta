# 🎓 Faculty Attendance Portal (Installable Web & Desktop App)

A modern, customizable **Faculty Attendance, Timetable, Sections & Student Management Portal** built with React, Vite, Express, and SheetJS (`xlsx`).

The portal opens directly into the **Attendance Dashboard** with whatever default Sections, Students, Timetable, and Faculty Contacts you have saved and pushed in `server/data/`. Every visitor sees that published data immediately and can **freely edit, replace, or customize their own copy** privately on their device (`localStorage`).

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

- **Pre-Loaded & Editable Data**: Opens directly with the repository's published Sections, Students, and Timetable (`server/data/*.json`). Any visitor can add, edit, upload Excel sheets, or clear their own local copy without affecting others.
- **Sections Management**: Add multiple sections, upload student/timetable Excel sheets directly per section, or delete sections cleanly.
- **Timetable & Student Excel Import/Export**: Supports `.xlsx`, `.xls`, and `.csv` with automatic weekly grid detection (including merged cells and `(P)`/`(L)`/`(T)` session stripping).
- **Attendance Dashboard**: 6-column Matrix, Cards, and Table views with Period-synced subject selection, Rapid Key-In Absent dialog, Donut attendance analytics, WhatsApp formatted report sharing, and Excel/CSV export.
- **Attendance History**: Preserved historical session snapshots, Excel export, and Clear History option.
- **Offline & Local Persistence**: Uses local browser storage (`localStorage` + Service Worker PWA cache) when hosted live or installed as a desktop app, and syncs with the Express JSON backend (`server/data/*.json`) when run locally.

---

## 📤 How to Publish Your Own Updated Data

1. Run the portal locally with `npm run dev` and open `http://localhost:3000`.
2. Add your **Sections**, upload your **Students** and **Timetable** Excel sheets, and save any **Faculty Contacts** on the webpage (Express automatically saves them to `server/data/*.json`).
3. Commit and push your changes (`git add -A && git commit -m "Update portal data" && git push`). GitHub Pages / Vercel will automatically publish your updated data for everyone!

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
