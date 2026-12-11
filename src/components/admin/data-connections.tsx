"use client";
/**
 * Flowchart (Dotmira catalog)
 * Author: AlgorizeTech
 * Source: Avara UI
 * License: MIT
 * Credits: Avara UI — Copyright (c) 2025-2026 AlgorizeTech, MIT License
 * Retrieved: 2026-12-07. Adapted for GESTION-PEDIDOS: responsive layout, real states and accessible selection.
 * Database: Dotmira Catalog © IP A. O. Ivanenko
 * Ref: dm-0d74547c240471a5
 * License text:
 * MIT License
 * 
 * Copyright (c) 2026 AlgorizeTech
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * 
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Cloud, Database, FileSpreadsheet, HardDrive, RefreshCw, Unplug } from "lucide-react";
import type { DriveState } from "@/lib/drive";
import { DesignCard } from "./design-page";

type NodeId = "system" | "drive" | "backup" | "contingency";
type Status = "ready" | "warning" | "error";
type Connector = { id: string; path: string; from: NodeId; to: NodeId; available: boolean };

/** Adaptación del Flowchart de Avara UI. Las líneas unen nodos reales, sin simular transferencias. */
export function DataConnections({ drive, backupCount, lastBackupDay, lastBackupOk, contingencyId, onRefresh, refreshing }: {
  drive: DriveState; backupCount: number | null; lastBackupDay: string | null; lastBackupOk: boolean | null;
  contingencyId: string | null; onRefresh: () => void; refreshing: boolean;
}) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<NodeId>("drive");
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const connected = drive === "conectado";
  const backupReady = connected && backupCount !== null && backupCount > 0 && lastBackupOk !== false;
  const contingencyReady = connected && !!contingencyId;
  const driveLabel = { conectado: "Conectado", sin_conectar: "Sin conectar", sin_carpeta: "Falta elegir carpeta", desconectado: "Reconectar cuenta" }[drive];
  const backupStatus: Status = connected && (backupCount === null || lastBackupOk === false) ? "error" : backupReady ? "ready" : "warning";
  const date = lastBackupDay ? `${lastBackupDay.slice(8, 10)}/${lastBackupDay.slice(5, 7)}/${lastBackupDay.slice(0, 4)}` : null;
  const nodes = [
    { id: "system" as const, title: "Gestión de pedidos", subtitle: "Sistema", icon: Database, status: "ready" as Status, label: "Disponible", detail: "La información del estudio se consulta desde el sistema. Exportar, importar y hacer respaldos son acciones independientes." },
    { id: "drive" as const, title: "Google Drive", subtitle: "Almacenamiento", icon: Cloud, status: (connected ? "ready" : drive === "desconectado" ? "error" : "warning") as Status, label: driveLabel, detail: connected ? "La cuenta y la carpeta de Drive están configuradas. Los resultados de exportación y respaldo confirman cada operación; esta vista no es una sincronización continua." : drive === "sin_carpeta" ? "La cuenta está vinculada. Elige una carpeta desde la casilla Almacenamiento para guardar exportaciones y respaldos." : "Conecta o vuelve a autorizar Google Drive desde la casilla Almacenamiento. Puedes seguir descargando e importando archivos locales." },
    { id: "backup" as const, title: "Respaldos", subtitle: "Copia de seguridad", icon: HardDrive, status: backupStatus, label: !connected ? "Requiere Drive" : backupCount === null ? "No se pudo consultar" : lastBackupOk === false ? "Último intento fallido" : backupReady ? `${backupCount} ${backupCount === 1 ? "copia disponible" : "copias disponibles"}` : "Sin copias todavía", detail: !connected ? "Conecta Drive para consultar y guardar respaldos." : backupCount === null ? "No se pudo leer la carpeta de respaldos. Actualiza el estado o revisa la conexión desde la casilla Almacenamiento." : lastBackupOk === false ? "El último respaldo falló. Las copias anteriores, si existen, se conservan; revisa la conexión e intenta hacer un respaldo." : date ? `Última copia disponible: ${date}. Puedes abrir los archivos o crear una copia desde Respaldos diarios.` : "Todavía no hay copias. Puedes crear el primer respaldo desde Respaldos diarios." },
    { id: "contingency" as const, title: "Contingencia", subtitle: "Planilla de trabajo", icon: FileSpreadsheet, status: (contingencyReady ? "ready" : "warning") as Status, label: !connected ? "Requiere Drive" : contingencyReady ? "Planilla creada" : "Pendiente de respaldo", detail: !connected ? "Conecta Drive para acceder a la planilla de contingencia." : contingencyReady ? "La planilla se generó con un respaldo. Ábrela desde la sección de contingencia; sus cambios se incorporan al sistema solo después de revisar y confirmar la importación." : "La planilla se crea con el primer respaldo. Después podrás abrirla e importarla cuando lo necesites." },
  ];

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => {
      const bounds = element.getBoundingClientRect();
      const box = (id: NodeId) => element.querySelector<HTMLElement>(`[data-node="${id}"]`)!.getBoundingClientRect();
      const edges: [NodeId, NodeId, boolean][] = [["system", "drive", connected], ["drive", "backup", backupReady], ["drive", "contingency", contingencyReady]];
      setConnectors(edges.map(([from, to, available]) => {
        const a = box(from), b = box(to);
        let path: string;
        if (b.left > a.right + 10) {
          const x1 = a.right - bounds.left, y1 = a.top + a.height / 2 - bounds.top;
          const x2 = b.left - bounds.left, y2 = b.top + b.height / 2 - bounds.top;
          const mid = (x1 + x2) / 2;
          path = `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
        } else if (from === "drive" && to === "contingency") {
          const x1 = a.left - bounds.left, y1 = a.top + a.height / 2 - bounds.top;
          const x2 = b.left - bounds.left, y2 = b.top + b.height / 2 - bounds.top;
          path = `M ${x1} ${y1} H 8 V ${y2} H ${x2}`;
        } else {
          const x1 = a.left + a.width / 2 - bounds.left, y1 = a.bottom - bounds.top;
          const x2 = b.left + b.width / 2 - bounds.left, y2 = b.top - bounds.top;
          const mid = (y1 + y2) / 2;
          path = `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`;
        }
        return { id: `${from}-${to}`, from, to, available, path };
      }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.querySelectorAll("[data-node]").forEach((node) => observer.observe(node));
    measure();
    return () => observer.disconnect();
  }, [connected, backupReady, contingencyReady]);

  const current = nodes.find((node) => node.id === active)!;
  return <DesignCard className="data-connections">
    <header className="data-section-header">
      <div><h2>Estado de las conexiones</h2><p>Del sistema a tus copias, en una sola vista.</p></div>
      <button type="button" onClick={onRefresh} disabled={refreshing} className="data-button"><RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} />{refreshing ? "Actualizando…" : "Actualizar estado"}</button>
    </header>
    <div className="data-flowchart" ref={root} role="group" aria-label="Conexiones del sistema con Google Drive, respaldos y contingencia">
      <svg aria-hidden="true" className="data-flow-canvas">
        {connectors.map((edge) => <g key={edge.id} data-active={active === edge.from || active === edge.to} data-available={edge.available}>
          <path d={edge.path} className="data-flow-track" />
          {edge.available && <path d={edge.path} className="data-flow-stream" />}
        </g>)}
      </svg>
      {nodes.map(({ id, title, subtitle, icon: Icon, status, label }) => {
        const StatusIcon = status === "ready" ? CheckCircle2 : status === "error" ? Unplug : AlertCircle;
        return <button key={id} type="button" data-node={id} data-status={status} aria-pressed={active === id} aria-controls="data-connection-detail" aria-haspopup={id === "drive" ? "dialog" : undefined} onClick={() => { setActive(id); if (id === "drive") router.push("/datos?tab=drive", { scroll: false }); }} className="data-flow-node">
          <span className="data-flow-icon"><Icon className="size-5" strokeWidth={1.7} /></span>
          <span className="data-flow-copy"><span className="data-flow-subtitle">{subtitle}</span><span className="data-flow-title">{title}</span><span className="data-flow-status"><StatusIcon className="size-3.5 shrink-0" />{label}</span></span>
        </button>;
      })}
    </div>
    <div id="data-connection-detail" className="data-connection-detail" aria-live="polite" aria-atomic="true"><strong>{current.title}</strong><p>{current.detail}</p></div>
  </DesignCard>;
}
