"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

const ImportDialog = dynamic(() => import("@/components/admin/data-transfer").then(mod => mod.ImportDialog));

type Counts = { valid: number; errors: number } | "error" | null;
const ContingencyContext = createContext<{
  counts: Counts;
  refresh: () => void;
  openImport: (trigger: HTMLButtonElement) => void;
} | null>(null);

export function useContingency() {
  const context = useContext(ContingencyContext);
  if (!context) throw new Error("Falta ContingencyProvider");
  return context;
}

// El menú de escritorio, el menú móvil y Datos comparten una única consulta.
export function ContingencyProvider({ sheetId, children }: { sheetId: string | null; children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<{ sheetId: string; counts: Counts } | null>(null);
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => {
    setSnapshot(previous => previous?.counts === "error" ? null : previous);
    setRevision(n => n + 1);
  }, []);

  useEffect(() => {
    if (!sheetId) return;
    const source = sheetId;
    const controller = new AbortController();
    let tag: string | null = null;
    let reading = false;
    async function check() {
      if (document.hidden || reading) return;
      reading = true;
      try {
        const response = await fetch("/api/contingencia/pendientes", {
          cache: "no-store", signal: controller.signal,
          headers: tag ? { "If-None-Match": tag } : {},
        });
        if (response.status === 304) return;
        if (!response.ok) throw new Error();
        const data: Counts = await response.json();
        if (controller.signal.aborted) return;
        tag = response.headers.get("ETag");
        setSnapshot({ sheetId: source, counts: data });
      } catch {
        tag = null;
        if (!controller.signal.aborted) setSnapshot({ sheetId: source, counts: "error" });
      } finally {
        reading = false;
      }
    }
    const initial = window.setTimeout(check, 0);
    const timer = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      controller.abort();
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [sheetId, revision]);

  const counts = snapshot?.sheetId === sheetId ? snapshot.counts : null;
  function closeImport() {
    setTrigger(null);
    refresh();
    requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
  }

  return (
    <ContingencyContext.Provider value={{ counts, refresh, openImport: setTrigger }}>
      {children}
      {sheetId && trigger && (
        <ImportDialog mode="contingencia" shared connected demo={false} close={closeImport} />
      )}
    </ContingencyContext.Provider>
  );
}
