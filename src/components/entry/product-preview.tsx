"use client";

import { useId, useState } from "react";
import { ArrowUpRight, CalendarDays, Check, CheckCircle2, ChevronRight, ClipboardList, Clock3, FolderOpen, LayoutDashboard, Wallet } from "lucide-react";
import { BrandMark } from "@/components/layout/brand";

const ITEMS = [
  { name: "Panel de arquitectura A1", category: "Paneles", status: "En proceso", due: "Hoy", icon: Clock3, detail: "Composición, láminas y entrega del panel." },
  { name: "Plano de distribución", category: "Planos", status: "Por tomar", due: "Mañana", icon: ClipboardList, detail: "Planta, distribución y detalles del proyecto." },
  { name: "Modelo 3D de vivienda", category: "Modelado 3D", status: "Terminado", due: "Esta semana", icon: CheckCircle2, detail: "Modelo, vistas y archivos de entrega." },
];
const VIEWS = [{ id: "trabajos", label: "Trabajos", icon: ClipboardList }, { id: "agenda", label: "Agenda", icon: CalendarDays }, { id: "pagos", label: "Pagos", icon: Wallet }] as const;
type View = (typeof VIEWS)[number]["id"];

/** Vista pública e interactiva de la interfaz. No consulta ni expone pedidos del estudio. */
export function ProductPreview({ studio }: { studio: string }) {
  const [view, setView] = useState<View>("trabajos");
  const [selected, setSelected] = useState(0);
  const panelId = useId();
  return <div className="entry-product app-frame" id="vista-del-sistema" aria-label="Vista de demostración de Gestión de pedidos">
    <div className="entry-window-bar"><span className="entry-window-dots" aria-hidden="true"><i /><i /><i /></span><span>Gestión de pedidos</span><span className="entry-demo-label">Demostración</span></div>
    <div className="entry-app-body">
      <aside className="entry-app-sidebar" aria-hidden="true"><BrandMark size={23} /><LayoutDashboard /><ClipboardList className="active" /><CalendarDays /><Wallet /><FolderOpen /><span className="entry-app-avatar">E</span></aside>
      <div className="entry-app-content">
        <div className="entry-app-topline"><span>{studio}</span><span className="entry-app-live"><span />Tu espacio de trabajo</span></div>
        <div className="entry-app-heading"><h2>{VIEWS.find((item) => item.id === view)?.label}</h2><span className="entry-app-count">{ITEMS.length} ítems</span></div>
        <div className="entry-preview-tabs" role="tablist" aria-label="Vista de la demostración">
          {VIEWS.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" id={`${panelId}-${id}`} aria-selected={view === id} aria-controls={panelId} tabIndex={view === id ? 0 : -1} onClick={() => setView(id)} onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const index = VIEWS.findIndex((item) => item.id === view);
            const next = event.key === "Home" ? 0 : event.key === "End" ? VIEWS.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + VIEWS.length) % VIEWS.length;
            setView(VIEWS[next].id);
            document.getElementById(`${panelId}-${VIEWS[next].id}`)?.focus();
          }}><Icon size={15} />{label}</button>)}
        </div>
        <div id={panelId} role="tabpanel" aria-labelledby={`${panelId}-${view}`} className="entry-preview-panel">
          {view === "trabajos" && <>
            <div className="entry-list-caption"><span>Servicio</span><span>Estado</span></div>
            {ITEMS.map(({ name, category, status, icon: Icon }, index) => <button type="button" className="entry-preview-row" aria-pressed={selected === index} key={name} onClick={() => setSelected(index)}><span className="entry-row-mark">{String(index + 1).padStart(2, "0")}</span><span className="entry-row-copy"><strong>{name}</strong><small>{category}</small></span><span className="entry-row-status"><Icon size={14} />{status}</span><ChevronRight size={14} className="entry-row-arrow" /></button>)}
            <div className="entry-selection-detail" aria-live="polite"><span className="entry-detail-icon"><FolderOpen size={18} /></span><span><strong>{ITEMS[selected].name}</strong><small>{ITEMS[selected].detail}</small></span><ArrowUpRight size={16} aria-hidden="true" /></div>
          </>}
          {view === "agenda" && <div className="entry-agenda-preview"><div className="entry-agenda-days">{["L", "M", "M", "J", "V"].map((day, index) => <span key={index} className={index === 2 ? "active" : ""}>{day}<b>{index + 7}</b></span>)}</div>{ITEMS.map((item) => <div key={item.name} className="entry-agenda-line"><span>{item.due}</span><strong>{item.name}</strong><Clock3 size={15} /></div>)}</div>}
          {view === "pagos" && <div className="entry-payments-preview"><div className="entry-payment-head"><Wallet size={20} /><span>Seguimiento de cobros</span></div>{ITEMS.map((item, index) => <div className="entry-payment-line" key={item.name}><span><strong>{item.name}</strong><small>{index === 2 ? "Pago completo" : "Adelanto y saldo"}</small></span><span>{index === 2 ? <><Check size={14} />Registrado</> : "Por revisar"}</span></div>)}</div>}
        </div>
        <div className="entry-app-bottom"><span className="entry-app-bottom-dot" /><span>Un pedido, todo su seguimiento.</span><span className="entry-app-bottom-line" /></div>
      </div>
    </div>
  </div>;
}
