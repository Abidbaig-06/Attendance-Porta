# 🎓 Faculty Attendance Portal (Cloud Database + Installable Web & Desktop App)

A modern, customizable **Faculty Attendance, Timetable, Sections & Student Management Portal** built with React, Vite, Express, SheetJS (`xlsx`), and **Supabase (PostgreSQL + Faculty Authentication)**.

Every faculty member creates their own account, starts with a **clean 3-step setup screen**, and stores their own sections, students, timetable, and attendance history privately in their own **PostgreSQL cloud database** (with automatic local fallback when running offline or locally without Supabase keys).

---

## 🗄️ Connect Your Supabase PostgreSQL Database (3 Steps)

1. **Create a free Supabase project** at [supabase.com](https://supabase.com).
2. **Run the Database Schema**:
   - Open your Supabase Dashboard → **SQL Editor → New Query**.
   - Paste the contents of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
   - This creates `sections`, `students`, `timetable_entries`, `attendance_sessions`, and `faculty_contacts` tables with strict **Row-Level Security (RLS)** so each faculty login only sees their own data.
3. **Add your Project Keys**:
   - In Supabase Dashboard → **Project Settings → API**, copy your **Project URL** and **anon public key**.
   - **Locally**: copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
   - **Vercel**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Project Settings → Environment Variables**, then redeploy.
   - **GitHub Pages**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Repo Settings → Secrets and variables → Actions**.

*(Note: Under Supabase Authentication → Providers → Email, you can toggle **Confirm email** OFF if you want faculty accounts to sign in immediately without email verification.)*

---

## 💻 Install as a Desktop App (App-Like Experience)

> **Note:** GitHub only displays code and instructions. To install it as a Desktop App, open your **live hosted site** in **Google Chrome** or **Microsoft Edge**:

### Option A: Publish Live with GitHub Pages (Included Workflow)
1. In GitHub repository, open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Wait ~1 minute for **Actions** to finish, then open:
   **`https://abidbaig-06.github.io/Attendance-Porta/`**
4. Click the **Install** icon in Chrome/Edge's address bar (or click **`⬇️ Install App`** in the portal header).

### Option B: Deploy Live with Vercel
1. Import `Abidbaig-06/Attendance-Porta` on [vercel.com/new](https://vercel.com/new).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Environment Variables and click **Deploy**.
3. Open your live `.vercel.app` link and click **Install App**.

---

## ✨ Key Features

- **Faculty Accounts & Cloud Sync**: Sign up / sign in with Email & Password (`AuthPage`) backed by Supabase Auth + PostgreSQL RLS.
- **3-Step First-Time Setup Entry Page**: Add Section Number → Upload Students Excel → Upload Timetable Excel.
- **Sections Management**: Manage multiple sections, upload rosters/schedules per section, or delete sections cleanly (deleting the last section returns to Setup).
- **Attendance Dashboard**: 6-column Matrix, Cards, and Table views with Period-synced subject selection, Rapid Key-In Absent dialog, Donut analytics, WhatsApp formatted report sharing, and Excel/CSV export.
- **Attendance History**: Preserved historical session snapshots, Excel export, and Clear History option.

---

## 🛠️ Run Locally

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure Supabase cloud database
cp .env.example .env

# 3. Run Express backend (port 5000) + Vite frontend (port 3000)
npm run dev

# 4. Build for production
npm run build
```
