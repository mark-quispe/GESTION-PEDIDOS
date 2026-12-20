"use client";

import "./nav-skin.css";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ComponentType } from "react";
import {
  CalendarDays,
  ChartColumn,
  ChevronRight,
  ClipboardList,
  Database,
  Ellipsis,
  Eye,
  FileSpreadsheet,
  ExternalLink,
  History,
  LayoutDashboard,
  LogOut,
  Shapes,
  Trash2,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { logout, setViewAsEmployee } from "@/actions/session";
import { BrandMark, BrandTile } from "@/components/layout/brand";
import { useContingency } from "./contingency-provider";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { initials } from "@/lib/domain";
import { cn } from "@/lib/utils";

type Icon = ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
type Item = { href: string; label: string; icon: Icon };

const MAIN: Item[] = [
  { href: "/", label: "Inicio", icon: LayoutDashboard },
  { href: "/trabajos", label: "Trabajos", icon: ClipboardList },
  { href: "/clientes", label: "Clientes", icon: Users },
  { href: "/agenda", label: "Agenda", icon: CalendarDays },
];

/** Empleado y Producción ven Servicios en solo lectura, debajo de Agenda. */
const STAFF_EXTRA: Item[] = [{ href: "/servicios", label: "Servicios", icon: Shapes }];

const ADMIN: Item[] = [
  { href: "/pagos", label: "Pagos", icon: Wallet },
  { href: "/estadisticas", label: "Estadísticas", icon: ChartColumn },
  { href: "/equipo", label: "Equipo", icon: UserCog },

  { href: "/servicios", label: "Servicios", icon: Shapes },
  { href: "/datos", label: "Datos", icon: Database },
  { href: "/eliminados", label: "Eliminados", icon: Trash2 },
  { href: "/historial", label: "Historial", icon: History },
];

export type SystemStatus = {
  ok: boolean;
  label: string;
  drive: string;
  driveOk: boolean;
  backup: string;
  backupOk: boolean;
  contingency: { label: string; href: string | null };
};

export type NavUser = { name: string; roleLabel: string; isAdmin: boolean; viewAsEmployee: boolean; demo: boolean; contingencyUrl: string | null };

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

function NavLink({ item, active }: { item: Item; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "row flex min-h-9 items-center gap-2.5 rounded-md px-3 text-sm",
        active ? "bg-line text-fg" : "text-fg-2 [&_svg]:text-muted",
      )}
    >
      <Icon className="size-4" strokeWidth={1.7} />
      <span>{item.label}</span>
    </Link>
  );
}

function ContingencySummary({ onImport }: { onImport?: () => void }) {
  const { counts, refresh, openImport } = useContingency();
  return (
    <div className="nav-contingency" role="status" aria-atomic="true">
      {!counts ? "Consultando…"
        : counts === "error" ? <button type="button" onClick={refresh}>No disponible · Reintentar</button>
        : !counts.valid && !counts.errors ? <span>Sin pendientes</span>
        : (
          <button
            type="button"
            aria-haspopup="dialog"
            title="Importar cambios de contingencia"
            onClick={event => onImport ? onImport() : openImport(event.currentTarget)}
          >
            {counts.valid > 0 && <span className="text-info">{counts.valid} por importar</span>}
            {counts.errors > 0 && <span className="text-danger">{counts.errors} por corregir</span>}
            <span className="sr-only">Importar cambios de contingencia</span>
          </button>
        )}
    </div>
  );
}

/** Ventanita Sistema del menú admin (RF-20, RF-56). */
function SystemCard({ status, onImport }: { status: SystemStatus; onImport?: () => void }) {
  return (
    <section aria-label="Estado del sistema" className="flex flex-col gap-2 rounded-lg border bg-surface px-3 py-2.5">
      <header className="flex items-center justify-between border-b border-line pb-2">
        <span className="font-mono text-[11px] text-muted">Sistema</span>
        <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
          <span
            aria-hidden
            className={cn("size-[7px] rounded-full", status.ok ? "bg-success shadow-[0_0_0_3px_var(--success-soft)]" : "bg-danger shadow-[0_0_0_3px_var(--danger-soft)]")}
          />
          {status.label}
        </span>
      </header>
      <Row label="Drive" value={status.drive} bad={!status.driveOk} href="/datos?tab=drive" />
      <Row label="Respaldo diario" value={status.backup} bad={!status.backupOk} href="/datos?tab=respaldo" />
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted">Contingencia</span>
        {status.contingency.href ? (
          <a
            href={status.contingency.href}
            target="_blank"
            rel="noreferrer"
            title="Abrir la planilla de contingencia en Drive"
            className="font-mono text-[11px] underline decoration-border-strong underline-offset-[3px]"
          >
            {status.contingency.label}
          </a>
        ) : (
          <span className="font-mono text-[11px] text-faint">{status.contingency.label}</span>
        )}
      </div>
      {status.driveOk && status.contingency.href && <ContingencySummary onImport={onImport} />}
    </section>
  );
}

function Row({ label, value, bad, href }: { label: string; value: string; bad?: boolean; href: string }) {
  return (
    <Link href={href} className="flex items-baseline justify-between gap-2 text-xs">
      <span className="text-muted">{label}</span>
      <span className={cn("font-mono text-[11px]", bad ? "text-danger" : "text-fg")}>{value}</span>
    </Link>
  );
}

function useEyeShortcut(enabled: boolean, viewAsEmployee: boolean) {
  const router = useRouter();
  const [, start] = useTransition();
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        start(async () => {
          await setViewAsEmployee(!viewAsEmployee);
          router.refresh();
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, viewAsEmployee, router]);
}

export function Sidebar({ user, studioName, system }: { user: NavUser; studioName: string; system: SystemStatus | null }) {
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = navRef.current;
    if (!root) return;
    let timer: ReturnType<typeof setTimeout>;
    let active: Element | null = null;
    let candidate: Element | null = null;
    const schedule = (target: EventTarget | null) => {
      const element = target instanceof Element ? target.closest("a.row, button") : null;
      const next = element && root.contains(element) ? element : null;
      if (candidate === next) return;
      candidate = next;
      clearTimeout(timer);
      timer = setTimeout(() => {
        active?.removeAttribute("data-hover-priority");
        next?.setAttribute("data-hover-priority", "");
        active = next;
      }, 60);
    };
    const over = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.target); };
    const out = (event: PointerEvent) => { if (event.pointerType === "mouse") schedule(event.relatedTarget); };
    root.addEventListener("pointerover", over);
    root.addEventListener("pointerout", out);
    return () => {
      clearTimeout(timer);
      active?.removeAttribute("data-hover-priority");
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerout", out);
    };
  }, []);
  const pathname = usePathname();
  const router = useRouter();
  const [pending, start] = useTransition();
  const showAdmin = user.isAdmin && !user.viewAsEmployee;
  useEyeShortcut(user.isAdmin, user.viewAsEmployee);

  const toggleView = () =>
    start(async () => {
      await setViewAsEmployee(!user.viewAsEmployee);
      router.refresh();
    });

  return (
    <nav ref={navRef} aria-label="Principal" className="nav-skin sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col border-r bg-side px-3.5 py-5 md:flex">
      <BrandTile name={studioName} className="mb-3.5 border-b px-1 pb-[18px]" />
      <div className="scroll-thin -mx-1 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-1 pb-3">
      {showAdmin && <p className="mb-1 px-3 font-mono text-[11px] text-muted">Operación</p>}
      {MAIN.map((it) => (
        <NavLink key={it.href} item={it} active={isActive(pathname, it.href)} />
      ))}
      {!showAdmin && STAFF_EXTRA.map((it) => <NavLink key={it.href} item={it} active={isActive(pathname, it.href)} />)}
      {!showAdmin && user.contingencyUrl && (
        <a className="row flex min-h-9 items-center gap-2.5 rounded-md px-3 text-sm text-fg-2 [&_svg]:text-muted" href={user.contingencyUrl} target="_blank" rel="noreferrer">
          <FileSpreadsheet size={16} strokeWidth={1.7} /> Contingencia <ExternalLink size={13} />
        </a>
      )}
      {showAdmin && (
        <>
          <p className="mt-4 mb-1 px-3 font-mono text-[11px] text-muted">Administración</p>
          {ADMIN.map((it) => (
            <NavLink key={it.href} item={it} active={isActive(pathname, it.href)} />
          ))}
        </>
      )}      </div>
      <div className="flex flex-col gap-3 border-t pt-3.5">
        {showAdmin && system && <SystemCard status={system} />}
        <ThemeToggle className="self-start" />
        <div className="flex items-center justify-between gap-1.5">
          <div className="min-w-0 flex-1 leading-snug">
            <p className="truncate text-sm">{user.name}</p>
            <p className={cn("truncate font-mono text-[11px]", user.viewAsEmployee ? "text-info" : "text-muted")}>
              {user.viewAsEmployee ? "Viendo como empleado" : user.roleLabel}
            </p>
          </div>
          {user.isAdmin && (
            <span className="group relative inline-flex">
              <button
                type="button"
                onClick={toggleView}
                disabled={pending}
                aria-label={user.viewAsEmployee ? "Volver a administrador" : "Ver como empleado"}
                aria-pressed={user.viewAsEmployee}
                className={cn(
                  "press grid size-8 place-items-center rounded-md border text-muted hover-fine:hover:text-fg",
                  user.viewAsEmployee && "border-info-line bg-info-soft text-info",
                )}
              >
                <Eye className="size-4" strokeWidth={1.8} />
              </button>
              <span
                role="tooltip"
                className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 scale-[0.97] rounded-md border bg-surface px-2 py-1 text-xs whitespace-nowrap opacity-0 transition-[opacity,transform] delay-0 duration-150 group-hover:scale-100 group-hover:opacity-100 group-hover:delay-500"
              >
                {user.viewAsEmployee ? "Volver a administrador" : "Ver como empleado"} <span className="font-mono text-faint">⇧ E</span>
              </span>
            </span>
          )}
          <form action={logout}>
            <button type="submit" aria-label="Salir" title="Salir" className="press grid size-8 place-items-center rounded-md text-fg hover-fine:hover:bg-hover">
              <LogOut className="size-4" strokeWidth={1.8} />
            </button>
          </form>
        </div>
      </div>
    </nav>
  );
}

/** RNF-03: en el celular, el menú se vuelve una barra de pestañas abajo. */
export function MobileTabs({ user, studioName, system }: { user: NavUser; studioName: string; system: SystemStatus | null }) {
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  const { openImport } = useContingency();
  const moreButton = useRef<HTMLButtonElement>(null);
  const importAfterClose = useRef(false);
  const showAdmin = user.isAdmin && !user.viewAsEmployee;
  const extra = showAdmin ? ADMIN : STAFF_EXTRA;
  const closeButton = useRef<HTMLButtonElement>(null);
  const inMore = extra.some((it) => isActive(pathname, it.href));
  const router = useRouter();
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!more) return;
    const desktop = matchMedia("(min-width: 48rem)");
    const closeOnDesktop = () => { if (desktop.matches) setMore(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [more]);

  const viewLabel = user.viewAsEmployee ? "Volver a administrador" : "Ver como empleado";
  return (
    <>
      <header className="nav-skin mobile-head sticky top-0 z-30 flex items-center justify-between gap-3 md:hidden">
        <span className="flex min-w-0 items-center gap-2.5">
          <BrandMark size={22} />
          <span className="truncate text-base font-semibold tracking-tight">{studioName}</span>
        </span>
        <span className="mobile-avatar" title={user.name}>{initials(user.name)}</span>
      </header>
      <nav aria-label="Principal" className="nav-skin mobile-tabs fixed inset-x-0 bottom-0 z-40 flex md:hidden">
        {MAIN.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={isActive(pathname, href) ? "page" : undefined}>
            <Icon size={22} strokeWidth={1.8} />
            {label}
          </Link>
        ))}
        <Dialog.Root open={more} onOpenChange={setMore}>
          <Dialog.Trigger ref={moreButton} data-current={inMore}>
            <Ellipsis size={22} strokeWidth={2.2} />
            Más
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
            <Dialog.Content className="nav-skin mobile-more sheet-up fixed inset-x-0 bottom-0 z-50 mx-auto flex flex-col outline-none"
              onCloseAutoFocus={() => {
                // Espera a que Más libere el foco antes de abrir el siguiente diálogo.
                if (importAfterClose.current && moreButton.current) openImport(moreButton.current);
                importAfterClose.current = false;
              }}
              aria-describedby={undefined} onOpenAutoFocus={(event) => {
                event.preventDefault();
                closeButton.current?.focus({ preventScroll: true });
              }}>
              <Dialog.Title className="sr-only">Más opciones</Dialog.Title>
              <header className="flex items-center gap-3">
                <span className="mobile-avatar">{initials(user.name)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{user.name}</p>
                  <p className="truncate text-[13px] text-muted">{user.viewAsEmployee ? "Viendo como empleado" : user.roleLabel}</p>
                </div>
                {user.isAdmin && (
                  <button type="button" disabled={pending} aria-label={viewLabel} title={viewLabel}
                    aria-pressed={user.viewAsEmployee}
                    onClick={() => start(async () => {
                      await setViewAsEmployee(!user.viewAsEmployee);
                      setMore(false);
                      router.refresh();
                    })}>
                    <Eye size={19} />
                  </button>
                )}
                <Dialog.Close ref={closeButton} aria-label="Cerrar menú"><X size={20} /></Dialog.Close>
              </header>
              <div className="mobile-menu-scroll scroll-thin" onClick={(event) => {
                // Incluye los enlaces del sistema que solo cambian la consulta de /datos.
                if (event.target instanceof Element && event.target.closest("a[href]")) setMore(false);
              }}>
                <nav aria-label="Más secciones">
                  {extra.map(({ href, label, icon: Icon }) => (
                    <Link key={href} href={href} aria-current={isActive(pathname, href) ? "page" : undefined}>
                      <Icon size={19} strokeWidth={1.7} />
                      {label}
                      <ChevronRight aria-hidden size={16} />
                    </Link>
                  ))}
                  {!showAdmin && user.contingencyUrl && (
                    <a href={user.contingencyUrl} target="_blank" rel="noreferrer">
                      <FileSpreadsheet size={19} strokeWidth={1.7} /> Contingencia <ExternalLink aria-hidden size={16} />
                    </a>
                  )}
                </nav>
                {showAdmin && system && <SystemCard status={system} onImport={() => {
                  importAfterClose.current = true;
                  setMore(false);
                }} />}
              </div>
              <footer className="flex items-center justify-between gap-2">
                <ThemeToggle />
                <form action={logout}>
                  <button type="submit" className="press flex h-11 items-center gap-2 px-2 text-sm font-medium">
                    <LogOut size={17} /> Salir
                  </button>
                </form>
              </footer>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </nav>
    </>
  );
}
