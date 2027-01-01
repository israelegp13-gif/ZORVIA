import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./premium-motion.css";
import "./business-showcase.css";

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
      console.warn("ZORVIA: não foi possível registrar o service worker.", error);
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
