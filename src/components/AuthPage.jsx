import React, { useState } from "react";
import { supabase } from "../services/supabaseClient";

export default function AuthPage({ onShowToast }) {
  const [mode, setMode] = useState("signin"); // "signin" | "signup"
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!supabase) return;

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError("Please enter both email and password.");
      return;
    }
    if (mode === "signup" && password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setError("");
    setInfoMessage("");
    setIsLoading(true);

    try {
      if (mode === "signin") {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password
        });
        if (signInErr) throw signInErr;
        onShowToast?.("Signed in to your faculty portal.", "success");
      } else {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: fullName.trim() || cleanEmail.split("@")[0]
            }
          }
        });
        if (signUpErr) throw signUpErr;

        if (!data.session) {
          setInfoMessage(
            "Account created! Please check your email inbox to confirm your address, then sign in."
          );
          setMode("signin");
        } else {
          onShowToast?.("Faculty account created & signed in!", "success");
        }
      }
    } catch (err) {
      setError(err.message || "Authentication failed. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="setup-entry-wrapper">
      <form
        className="setup-entry-card"
        style={{ maxWidth: "460px" }}
        onSubmit={handleSubmit}
      >
        <div className="setup-entry-header">
          <div className="brand-logo" aria-hidden="true">AP</div>
          <div>
            <span className="mgmt-eyebrow">Cloud Faculty Account</span>
            <h1 className="setup-entry-title" style={{ fontSize: "1.35rem" }}>
              Faculty Attendance Portal
            </h1>
            <p className="setup-entry-subtitle">
              Sign in so your sections, students, timetable, and attendance sync privately to your
              own PostgreSQL cloud database.
            </p>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "0.5rem",
            padding: "0.25rem",
            background: "rgba(15, 23, 42, 0.05)",
            borderRadius: "10px"
          }}
        >
          <button
            type="button"
            className={`btn btn-sm ${mode === "signin" ? "btn-primary" : "btn-secondary"}`}
            style={mode !== "signin" ? { background: "transparent", borderColor: "transparent" } : {}}
            onClick={() => {
              setMode("signin");
              setError("");
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === "signup" ? "btn-primary" : "btn-secondary"}`}
            style={mode !== "signup" ? { background: "transparent", borderColor: "transparent" } : {}}
            onClick={() => {
              setMode("signup");
              setError("");
            }}
          >
            Create Account
          </button>
        </div>

        {mode === "signup" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <label htmlFor="auth-fullname" className="mgmt-label">
              Faculty Name (optional)
            </label>
            <input
              id="auth-fullname"
              type="text"
              className="input-control"
              placeholder="e.g. Dr. Ramesh Kumar"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
          <label htmlFor="auth-email" className="mgmt-label">
            Faculty Email
          </label>
          <input
            id="auth-email"
            type="email"
            required
            className="input-control"
            placeholder="you@college.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
          <label htmlFor="auth-password" className="mgmt-label">
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={6}
            className="input-control"
            placeholder={mode === "signup" ? "Minimum 6 characters" : "Enter your password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
          />
        </div>

        {infoMessage && (
          <div className="alert-banner alert-info" style={{ margin: 0 }}>
            {infoMessage}
          </div>
        )}

        {error && (
          <div className="alert-banner alert-danger" style={{ margin: 0 }}>
            {error}
          </div>
        )}

        <button
          type="submit"
          className="btn btn-primary"
          disabled={isLoading}
          style={{ width: "100%", justifyContent: "center" }}
        >
          {isLoading
            ? "Please wait..."
            : mode === "signin"
              ? "Sign In to Portal"
              : "Create Faculty Account"}
        </button>
      </form>
    </div>
  );
}
