"use client";

import { useState } from "react";

const box = { maxWidth: 360, margin: "20vh auto", padding: 24, fontFamily: "system-ui, sans-serif", color: "#222" };
const field = { display: "block", width: "100%", boxSizing: "border-box", padding: 10, fontSize: 16, marginBottom: 12 };

export default function ExportPage() {
  const [password, setPassword] = useState("");
  const [state, setState] = useState({ status: "idle", message: "" });

  async function download(e) {
    e.preventDefault();
    setState({ status: "loading", message: "" });
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const { error } = await res.json().catch(() => ({}));
        throw new Error(error || "Erreur serveur.");
      }
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), {
        href: url,
        download: `peemente-export-${new Date().toISOString().slice(0, 10)}.xlsx`,
      });
      a.click();
      URL.revokeObjectURL(url);
      setPassword("");
      setState({ status: "done", message: "" });
    } catch (err) {
      setState({ status: "error", message: err.message });
    }
  }

  return (
    <main style={box}>
      <h1 style={{ fontSize: 20 }}>Export des données</h1>
      <form onSubmit={download}>
        <input
          type="password"
          autoComplete="current-password"
          aria-label="Mot de passe"
          placeholder="Mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          style={field}
        />
        <button type="submit" disabled={state.status === "loading"} style={{ ...field, cursor: "pointer" }}>
          {state.status === "loading" ? "Téléchargement…" : "Télécharger"}
        </button>
      </form>
      {state.status === "done" && (
        <p role="status" style={{ color: "green" }}>
          ✔ Terminé
          <button onClick={() => setState({ status: "idle", message: "" })} style={{ marginLeft: 12 }}>
            Terminer
          </button>
        </p>
      )}
      {state.status === "error" && (
        <p role="alert" style={{ color: "crimson" }}>
          ✖ Erreur : {state.message}
        </p>
      )}
    </main>
  );
}
