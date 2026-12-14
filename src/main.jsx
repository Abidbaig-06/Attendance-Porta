import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);
    if (window.location.protocol === "https:" || isLocal) {
      navigator.serviceWorker.register("./sw.js?v=4").catch(() => {});
    }
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
