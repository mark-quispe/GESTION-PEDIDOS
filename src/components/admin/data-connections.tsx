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

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Cloud, Database, FileSpreadsheet, HardDrive, RefreshCw, Settings2, Unplug } from "lucide-react";
import type { DriveState } from "@/lib/drive";
import { DesignCard } from "./design-page";

type NodeId = "system" | "drive" | "backup" | "contingency";
type Status = "ready" | "warning" | "error" | "blocked";
export type SheetStatus = "pending" | "ready" | "missing" | "unknown";
const routes = [
  { from: "system", to: "drive" },
  { from: "drive", to: "backup" },
  { from: "drive", to: "contingency" },
] as const;
type Route = (typeof routes)[number];
type Point = { x: number; y: number };
type Connector = Route & { path: string; start: Point; end: Point };

// Usamos coordenadas de layout para que la animación de entrada no desplace los puertos.
function measureRoutes(canvas: HTMLDivElement): Connector[] {
  const box = (id: NodeId) => {
    const el = canvas.querySelector<HTMLElement>(`[data-node="${id}"]`)!;
    return {
      left: el.offsetLeft, right: el.offsetLeft + el.offsetWidth,
      top: el.offsetTop, bottom: el.offsetTop + el.offsetHeight,
      x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2,
    };
  };
  const port = 4;
  return routes.map((route) => {
    const a = box(route.from);
    const b = box(route.to);
    if (b.left > a.right) {
      const branch = Math.sign(b.y - a.y);
      const start = { x: a.right + port, y: a.y + branch * 10 };
      const end = { x: b.left - port, y: b.y };
      const mid = (start.x + end.x) / 2;
      const path = branch
        ? `M ${start.x} ${start.y} H ${mid} V ${end.y} H ${end.x}`
        : `M ${start.x} ${start.y} H ${end.x}`;
      return { ...route, path, start, end };
    }
    // En móvil los dos destinos se bifurcan bajo Drive.
    const branch = route.from === "drive" ? Math.sign(b.x - a.x) : 0;
    const start = { x: a.x + branch * 10, y: a.bottom + port };
    const end = { x: b.x, y: b.top - port };
    const mid = (start.y + end.y) / 2;
    const path = branch
      ? `M ${start.x} ${start.y} V ${mid} H ${end.x} V ${end.y}`
      : `M ${start.x} ${start.y} V ${end.y}`;
    return { ...route, path, start, end };
  });
}

function FlowConnection({ edge, active }: { edge: Connector; active: boolean }) {
  return (
    <g data-active={active} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={edge.path} pathLength={1} className="data-flow-track" />
      <circle cx={edge.start.x} cy={edge.start.y} r="3.5" />
      <circle cx={edge.end.x} cy={edge.end.y} r="3.5" />
      <g className="data-flow-overlay">
        {active && <>
          <path d={edge.path} className="data-flow-glow" />
          <path d={edge.path} className="data-flow-stream" />
        </>}
      </g>
    </g>
  );
}

type ConnectionData = {
  drive: DriveState;
  backupCount: number | null;
  lastBackupDay: string | null;
  lastBackupOk: boolean | null;
  sheetStatus: SheetStatus;
};

const nodes = [
  { id: "system", title: "Gestión de pedidos", icon: Database },
  { id: "drive", title: "Google Drive", icon: Cloud },
  { id: "backup", title: "Respaldos", icon: HardDrive },
  { id: "contingency", title: "Contingencia", icon: FileSpreadsheet },
] as const;

// La cuenta por sí sola no habilita el flujo. Cada destino requiere su propia comprobación.
function connectionState({ drive, backupCount, lastBackupDay, lastBackupOk, sheetStatus }: ConnectionData):
  Record<NodeId, { status: Status; label: string }> & { message: string; action: string } {
  const system = { status: "ready", label: "Disponible" } as const;
  const blocked = { status: "blocked", label: "Requiere Drive" } as const;
  if (drive !== "conectado") {
    const config = {
      sin_conectar: { status: "warning", label: "Sin conectar", action: "Conectar Drive", message: "Conecta Google Drive para guardar las copias y la planilla de contingencia." },
      sin_carpeta: { status: "warning", label: "Falta elegir carpeta", action: "Elegir carpeta", message: "La cuenta está vinculada. Elige la carpeta donde se guardarán los respaldos." },
      desconectado: { status: "error", label: "Acceso interrumpido", action: "Reconectar Drive", message: "Vuelve a autorizar la cuenta de Google Drive para recuperar el acceso." },
    } as const;
    const setup = config[drive];
    return { system, drive: setup, backup: blocked, contingency: blocked, message: setup.message, action: setup.action };
  }

  const verified = backupCount !== null || sheetStatus === "ready";
  const backup: { status: Status; label: string } = backupCount === null
    ? { status: "error", label: "No se pudo consultar" }
    : lastBackupOk === false
      ? { status: "error", label: "Último intento fallido" }
      : backupCount > 0
        ? { status: "ready", label: `${backupCount} ${backupCount === 1 ? "copia disponible" : "copias disponibles"}` }
        : { status: "warning", label: "Sin copias todavía" };
  const contingency = {
    ready: { status: "ready", label: "Planilla disponible" },
    pending: { status: "warning", label: "Pendiente de respaldo" },
    missing: { status: "error", label: "Planilla no encontrada" },
    unknown: { status: "error", label: "Sin verificar" },
  } as const;
  const date = lastBackupDay?.split("-").reverse().join("/");
  let message = date ? `Última copia disponible del ${date}.` : "Las conexiones están disponibles.";
  if (!verified) message = "No se pudo verificar el acceso a Drive. Actualiza el estado o revisa los permisos.";
  else if (backupCount === null) message = "No se pudo leer la carpeta de respaldos. Revisa sus permisos.";
  else if (lastBackupOk === false) message = "El último respaldo falló. Revisa el motivo en Copias de seguridad.";
  else if (sheetStatus === "unknown") message = "No se pudo verificar la planilla de contingencia. Actualiza el estado.";
  else if (sheetStatus === "missing") message = "La planilla no está disponible. Revisa sus permisos o restaura la hoja original en Drive.";
  else if (!backupCount || sheetStatus === "pending") message = "Haz un respaldo en Copias de seguridad para completar la configuración.";

  return {
    system,
    drive: { status: verified ? "ready" : "error", label: verified ? "Conectado" : "Sin verificar" },
    backup,
    contingency: contingency[sheetStatus],
    message,
    action: "Configurar Drive",
  };
}

export function DataConnections({ onRefresh, refreshing, ...data }: ConnectionData & {
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const state = connectionState(data);

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => setConnectors(measureRoutes(element));
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.querySelectorAll("[data-node]").forEach((node) => observer.observe(node));
    measure();
    return () => observer.disconnect();
  }, []);

  return (
    <DesignCard className="data-connections">
      <header className="data-section-header">
        <div>
          <h2>Estado de las conexiones</h2>
          <p role="status">{state.message}</p>
        </div>
        <div className="dt-actions">
          <Link id="data-drive-settings" className="data-button" href="/datos?tab=drive" scroll={false} aria-haspopup="dialog">
            <Settings2 size={16} /> {state.action}
          </Link>
          <button type="button" onClick={onRefresh} disabled={refreshing} className="data-button data-refresh"
            aria-label={refreshing ? "Actualizando estado" : "Actualizar estado"} title="Actualizar estado">
            <RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} />
            <span>{refreshing ? "Actualizando…" : "Actualizar estado"}</span>
          </button>
        </div>
      </header>
      <div className="data-flowchart" role="group" aria-label="Conexiones de Google Drive" aria-busy={refreshing}>
        <div className="data-flow-layout" ref={root}>
          <svg aria-hidden="true" className="data-flow-canvas">
            {connectors.map((edge) => (
              <FlowConnection key={edge.to} edge={edge}
                active={state[edge.from].status === "ready" && state[edge.to].status === "ready"} />
            ))}
          </svg>
          {nodes.map(({ id, title, icon: Icon }) => {
            const { status, label } = state[id];
            const StatusIcon = status === "ready" ? CheckCircle2 : status === "error" ? Unplug : AlertCircle;
            return (
              <div key={id} data-node={id} data-status={status} className="data-flow-node">
                <span className="data-flow-icon"><Icon /></span>
                <span className="data-flow-copy">
                  <span className="data-flow-title">{title}</span>
                  <span className="data-flow-status"><StatusIcon />{label}</span>
                </span>
                {status === "ready" && <span aria-hidden="true" className="data-flow-dot" />}
              </div>
            );
          })}
        </div>
      </div>
    </DesignCard>
  );
}
