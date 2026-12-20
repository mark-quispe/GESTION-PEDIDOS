"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CloudOff, CloudUpload, Download, History, Settings2, Sheet, X } from "lucide-react";
import { toast } from "sonner";
import { backupNow } from "@/actions/data";
import { addDays, dayKey, dayMonth, daysBetween, limaInstant, monthLong, monthStart, timeLima, weekStart } from "@/lib/dates";
import type { backupActivity, listBackups } from "@/lib/data-io";
import { useHoverPriority } from "@/lib/use-hover-priority";
import { DialogContent, DialogRoot, DialogTrigger } from "@/components/ui/dialog";
import { DesignCard } from "./design-page";

export type BackupData = {
  sampleCalendar: boolean;
  today: string;
  backups: Awaited<ReturnType<typeof listBackups>> | null;
  activity: Awaited<ReturnType<typeof backupActivity>>;
  enabled: boolean;
  lastBackupOk: boolean | null;
  demo: boolean;
};
type BackupFile = NonNullable<BackupData["backups"]>[number];
/** Abre «Importar datos» con ese respaldo ya elegido. */
export type Restore = (file: BackupFile) => void;
type Entry = {
  day: string;
  time: string;
  origin: string;
  failed: boolean;
  reason?: string | null;
  file?: NonNullable<BackupData["backups"]>[number];
};

// La carpeta determina qué se puede abrir. El historial aporta el origen y los intentos sin archivo.
function getEntries(backups: BackupData["backups"], activity: BackupData["activity"]) {
  const files = new Set(backups?.map((file) => file.id));
  const events = new Map(activity.map((item) => [item.fileId, item]));
  const rows: Entry[] = [];
  for (const file of backups ?? []) {
    if (!file.day) continue;
    const event = events.get(file.id);
    const at = file.createdAt ?? event?.at;
    rows.push({
      day: file.day, time: at ? timeLima(at) : "", file, failed: false,
      origin: event ? (event.manual ? "Manual" : "Automático") : "Google Drive",
    });
  }
  for (const item of activity) {
    if (item.fileId && files.has(item.fileId)) continue;
    rows.push({
      day: dayKey(item.at), time: timeLima(item.at), failed: item.failed, reason: item.reason,
      origin: item.manual ? "Manual" : "Automático",
    });
  }
  return rows.sort((a, b) => b.day.localeCompare(a.day) || b.time.localeCompare(a.time));
}

function dateText(day: string) {
  return dayMonth(limaInstant(day)) + " " + day.slice(0, 4);
}

function BackupList({ entries, demo, onRestore }: { entries: Entry[]; demo: boolean; onRestore?: Restore }) {
  const ref = useRef<HTMLUListElement>(null);
  useHoverPriority(ref, ".data-backup-row");
  return (
    <ul className="data-backup-list" ref={ref}>
      {entries.map(({ day, time, origin, failed, file, reason }, i) => (
        <li key={file?.id ?? i} className="data-backup-row">
          <span className="dt-copy-date">
            <strong>{dateText(day)}</strong>
            <small>{file ? "Versión guardada · " + origin : (time || "Hora no registrada") + " · " + origin}</small>
          </span>
          {(!file || demo) && <span className="dt-result" data-state={failed ? "failed" : file ? "ready" : "unknown"}>
            {failed ? <CircleAlert size={15} /> : file ? <CircleCheck size={15} /> : <CloudOff size={15} />}
            {failed ? "Falló" : file ? "Disponible" : "Sin archivo visible"}
          </span>}
          {failed && <span className="dt-failure-reason">{reason || "Este intento no tiene un motivo registrado."}</span>}
          {file && !demo && (
            <span className="dt-file-links">
              <a className="dt-sheet-link" href={file.link} target="_blank" rel="noreferrer" aria-label={`Abrir en Google Sheets la copia del ${dateText(day)} ${time}`} title="Abrir en Google Sheets">
                <Sheet size={16} /> Google Sheets <ArrowUpRight size={13} />
              </a>
              <a className="dt-download" href={"/api/respaldos?id=" + encodeURIComponent(file.id)} aria-label={`Descargar copia del ${dateText(day)} ${time}`} title="Descargar Excel">
                <Download size={16} />
              </a>
              {onRestore && <button type="button" className="dt-restore" onClick={() => onRestore(file)}
                aria-label={`Restaurar la versión del ${dateText(day)} ${time}`} title="Revisar y cargar estos datos en el sistema">
                <History size={17} />
                <span><strong>Restaurar versión</strong><small>{dateText(day)}{time ? " · " + time : ""}</small></span>
              </button>}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function FullHistory({ entries, demo, onRestore }: { entries: Entry[]; demo: boolean; onRestore?: Restore }) {
  const [open, setOpen] = useState(false);
  return (
    <DialogRoot open={open} onOpenChange={setOpen}>
      <DialogTrigger className="dt-history-link"><History size={15} /> Ver historial completo</DialogTrigger>
      <DialogContent title="Historial de respaldos" className="design-page dt-modal dt-history-dialog"
        description="Copias disponibles en Drive e intentos registrados en los últimos 30 días. Horas de Lima.">
        <BackupList entries={entries} demo={demo} onRestore={onRestore && ((file) => { setOpen(false); onRestore(file); })} />
      </DialogContent>
    </DialogRoot>
  );
}

function MonthGrid({ today, entries, selected, select, unavailable }: {
  today: string; entries: Entry[]; selected: string | null; select: (day: string | null) => void; unavailable: boolean;
}) {
  const [month, setMonth] = useState(monthStart(today));
  const [focusDay, setFocusDay] = useState(today);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const start = weekStart(month);
  const next = monthStart(addDays(month, 31));
  const prev = monthStart(addDays(month, -1));
  const oldest = monthStart([addDays(today, -30), entries.at(-1)?.day ?? today].sort()[0]);
  const days = Array.from({ length: daysBetween(month, next) }, (_, i) => addDays(month, i));
  const title = monthLong(limaInstant(month)) + " " + month.slice(0, 4);

  function navigate(to: string) {
    setMonth(to);
    setFocusDay(to === monthStart(today) ? today : to);
    select(null);
  }

  return (
    <div className="dt-calendar">
      <div className="dt-month-head">
        <strong aria-live="polite">{title}</strong>
        <button aria-label="Mes anterior" disabled={month <= oldest} onClick={() => navigate(prev)}><ChevronLeft size={17} /></button>
        <button onClick={() => { navigate(monthStart(today)); select(today); }}>Hoy</button>
        <button aria-label="Mes siguiente" disabled={next > today} onClick={() => navigate(next)}><ChevronRight size={17} /></button>
      </div>
      <div className="dt-days" role="group" aria-label={"Respaldos de " + title} ref={ref}>
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => <span key={d} aria-hidden>{d}</span>)}
        {days.map((day, i) => {
          const items = entries.filter((item) => item.day === day);
          const failed = items.find((item) => item.failed);
          const reason = failed && (failed.reason || "Este intento no tiene un motivo registrado.");
          const ready = items.some((item) => item.file);
          const state = ready ? "ready" : failed ? "failed" : "unknown";
          const col = daysBetween(start, day) % 7;
          const results = items.map((item) => [item.time, item.failed ? "Falló" : item.file ? "Disponible" : "Sin archivo visible"].filter(Boolean).join(" · "));
          const label = items.length
            ? results.join(", ")
            : day > today ? "Fecha futura" : unavailable ? "Sin datos de Drive" : "Sin registro";
          return (
            <button key={day} type="button" data-day={day} data-state={state} className="dt-day"
              style={{ gridColumn: col + 1 }} disabled={day > today} tabIndex={day === focusDay ? 0 : -1}
              aria-label={[dateText(day), label, reason].filter(Boolean).join(" · ")} aria-pressed={selected === day} aria-current={day === today ? "date" : undefined}
              onFocus={() => { setFocusDay(day); setDismissed(null); }}
              onPointerEnter={() => setDismissed(null)}
              onClick={() => { select(selected === day ? null : day); setDismissed(day); }}
              onKeyDown={(e) => {
                if (e.key === "Escape") { setDismissed(day); select(null); return; }
                const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 7, ArrowUp: -7, Home: -i, End: days.length }[e.key];
                if (step === undefined) return;
                e.preventDefault();
                const target = days[Math.max(0, Math.min(i + step, days.length - 1))];
                ref.current?.querySelector<HTMLButtonElement>('[data-day="' + (target > today ? today : target) + '"]')?.focus();
              }}>
              {i + 1}
              {failed && <span className="dt-failure" aria-hidden>!</span>}
              {dismissed !== day && (
                <span aria-hidden className="dt-tip" data-side={col < 3 ? "start" : col > 3 ? "end" : "center"}>
                  <b>{dateText(day)}</b>
                  {!items.length && label}
                  {results.slice(0, 2).map((result, index) => <span key={index}>{result}</span>)}
                  {items.length > 2 && <span>Y {items.length - 2} más</span>}
                  {failed && <span className="dt-tip-reason">
                    {items.length > 2 && `Fallo de las ${failed.time} · `}{reason}
                  </span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="dt-legend">
        <span data-state="ready">Disponible</span><span data-state="failed">Falló</span>
        <span>{unavailable ? "Sin datos" : "Sin registro"}</span>
      </div>
    </div>
  );
}

function sampleEntry(day: string, time: string, manual: boolean, failed = false): Entry {
  return {
    day, time, origin: manual ? "Manual" : "Automático", failed,
    file: failed ? undefined : { id: day + time, day, name: "Prueba", link: "", createdAt: null },
  };
}

function sampleHistory(today: string) {
  const rows: Entry[] = [];
  for (let i = 0; i < 30; i++) {
    if ([3, 10, 17, 24].includes(i)) continue;
    const day = addDays(today, -i);
    if ([2, 5, 12, 20].includes(i)) rows.push(sampleEntry(day, "14:18", true));
    const attempt = sampleEntry(day, "03:00", false, [0, 1, 5, 11, 19, 26].includes(i));
    if (attempt.failed) attempt.reason = [
      "Drive tuvo un error temporal. Vuelve a intentarlo en unos minutos.",
      "Drive se quedó sin espacio. Libera espacio antes del próximo respaldo.",
      "Faltan permisos para guardar la planilla. Revisa el acceso a la carpeta en Drive.",
    ][i % 3];
    rows.push(attempt);
  }
  return rows;
}

export function BackupCalendar({ today, enabled, connected, backups, lastBackupOk, activity, demo, sampleCalendar, onRestore }: BackupData & { connected: boolean; onRestore?: Restore }) {
  const [showReal, setShowReal] = useState(false);
  const [trial, setTrial] = useState<Entry | null>(null);
  const simulated = sampleCalendar && !showReal;
  const [selected, select] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const entries = simulated ? sampleHistory(today) : getEntries(backups, activity);
  if (simulated && trial?.day === today) entries.unshift(trial);
  const retryToday = (simulated || connected) && !demo && entries[0]?.day === today && entries[0].failed;
  const shown = selected ? entries.filter((item) => item.day === selected) : entries.slice(0, 4);
  const latest = entries.find((item) => item.file);
  const unavailable = !simulated && (!connected || backups === null);

  function backup() {
    if (simulated) {
      setTrial(sampleEntry(today, timeLima(new Date()), true));
      toast.success("Reintento de prueba completado. No se escribió en Drive.");
      return;
    }
    start(async () => {
      try {
        const result = await backupNow();
        if (result.ok) {
          select(null);
          if (result.data?.referenceWarning) toast.warning("Copia guardada en Drive. " + result.data.referenceWarning);
          else toast.success("Copia guardada en Drive.");
        } else toast.error(result.error);
      } catch {
        toast.error("No se pudo verificar el respaldo. Revisa el historial antes de reintentar.");
      }
      router.refresh();
    });
  }

  return (
    <DesignCard className="dt-backups">
      <header className="dt-top">
        <div>
          <h2>Copias de seguridad</h2>
          <p>{simulated ? "Datos de prueba · Últimos 30 días · Hora de Lima" :
            (enabled ? "Google Sheets · Copia diaria a las 03:00 (Lima)" : "Google Sheets · Copias diarias pausadas") + " · Conservación de 30 días"}</p>
        </div>
        <div className="dt-actions">
          {sampleCalendar && <button type="button" className="data-button" onClick={() => {
            select(null);
            setShowReal(!showReal);
          }}>{simulated ? "Ver datos reales" : "Ver datos de prueba"}</button>}
          <Link className="data-button" id="backup-settings" href="/datos?tab=respaldo" scroll={false} aria-haspopup="dialog">
            <Settings2 size={16} /> Configurar
          </Link>
          {(connected || simulated) && !demo && selected !== today && <button type="button" className="data-button fog-button" disabled={pending || (simulated && !!trial)} onClick={backup}>
            <CloudUpload size={17} /> {pending ? "Guardando…" : simulated ? trial ? "Prueba completada" : "Simular reintento de hoy" : retryToday ? "Reintentar respaldo de hoy" : "Crear respaldo manual"}
          </button>}
        </div>
      </header>
      <div className="dt-monitor">
        <MonthGrid today={today} entries={entries} selected={selected} select={select} unavailable={unavailable} />
        <div className="dt-history">
          <div className="dt-history-head">
            <h3 aria-live="polite">{selected ? dateText(selected) : "Actividad reciente"}</h3>
            {selected && <button onClick={() => select(null)}>Ver todos <X size={14} /></button>}
          </div>
          {!simulated && lastBackupOk === false && !selected && <p className="dt-alert"><CircleAlert size={16} /> El último respaldo falló.</p>}
          {unavailable && (
            <div className="dt-offline">
              <CloudOff size={26} strokeWidth={1.5} />
              <strong>{connected ? "No se pudo consultar Drive" : "Conecta Google Drive"}</strong>
              <p>{connected ? "Actualiza el estado o revisa los permisos de la carpeta de respaldos."
                : "El calendario mostrará las copias disponibles cuando vincules la carpeta del estudio."}</p>
              {!demo && <Link className="data-button fog-button" href="/datos?tab=drive" scroll={false}>Configurar Drive</Link>}
            </div>
          )}
          {!unavailable && !shown.length && (
            <div className="dt-offline">
              <CalendarDays size={25} />
              <strong>{selected ? "Sin registros para este día" : "Aún no hay copias"}</strong>
              <p>{selected ? "Elige otra fecha o vuelve a la actividad reciente." : "Haz el primer respaldo para guardar clientes, trabajos y pagos en Drive."}</p>
            </div>
          )}
          {shown.length > 0 && <BackupList entries={shown} demo={demo || simulated} onRestore={connected ? onRestore : undefined} />}
          {selected === today && (connected || simulated) && !demo && !(simulated && trial) && (
            <button type="button" className="data-button fog-button self-start" disabled={pending} onClick={backup}>
              <CloudUpload size={17} /> {pending ? "Guardando…" : simulated ? "Simular reintento" : retryToday ? "Reintentar respaldo" : "Crear respaldo manual"}
            </button>
          )}
          {selected && selected < today && !demo && shown.some(row => row.failed) && !shown.some(row => row.file) && (
            <div className="dt-recovery">
              <strong>Recuperar los registros del día</strong>
              <p>El Excel reúne los clientes y trabajos creados ese día y los pagos recibidos en esa fecha. Incluye cambios posteriores y no sustituye la copia original.</p>
              {simulated && <p>El fallo es simulado. El Excel usa los datos locales.</p>}
              <a className="data-button fog-button" href={`/api/export?desde=${selected}&hasta=${selected}`}>
                <Download size={16} /> Descargar Excel del {dateText(selected)}
              </a>
            </div>
          )}
          {entries.length > 0 && (
            <div className="dt-history-foot">
              {latest && <span>Última copia · {latest.day === today ? "Hoy" : dateText(latest.day)} {latest.time}</span>}
              <FullHistory entries={entries} demo={demo || simulated} onRestore={connected ? onRestore : undefined} />
            </div>
          )}
        </div>
      </div>
    </DesignCard>
  );
}
