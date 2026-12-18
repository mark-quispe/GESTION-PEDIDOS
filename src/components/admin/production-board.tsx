"use client";
import { ServicePagination } from "./service-pagination";
import { Segmented } from "@/components/ui/segmented";

import * as D from "@radix-ui/react-dialog";
import { JobDialogSurface } from "@/components/jobs/job-dialog-surface";
import "../jobs/payment-skin.css";
import "./production-skin.css";
import { useEntryStagger } from "@/lib/use-entry-stagger";
import { useHoverPriority } from "@/lib/use-hover-priority";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { ChevronUp, MessageCircle, Search, X } from "lucide-react";
import { toast } from "sonner";
import { createExterno, grantAccess, setRoles, setExternoActive, updateExterno } from "@/actions/users";
import type { Role } from "@/db/schema";
import type { DoneItem, ProdPeriod, ProdPerson, ProductionData } from "@/lib/queries/production";
import { formatPhone, initials, normalizeText } from "@/lib/domain";
import { dayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { UserRoleSwitch as Switch } from "./user-role-switch";
import { DialogRoot } from "@/components/ui/dialog";

type Skill = { code: string; name: string; categoryName: string };

const PERIODS: { value: ProdPeriod; label: string }[] = [
  { value: "semana", label: "Semana" },
  { value: "mes", label: "Mes" },
  { value: "3m", label: "3 meses" },
  { value: "ano", label: "Año" },
];
const SHADES = ["var(--fg)", "var(--muted)", "var(--bar)", "var(--border-strong)", "var(--border)"];
const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

const formatCompleted = (count: number) => `${count} ${count === 1 ? "ítem" : "ítems"}`;
const fmtH = (h: number) => `${new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 }).format(h)} h aprox.`;
/** «Plano cero y valorización» → «Plano cero». */
const shortCat = (c: string) => c.split(/ y | \(/)[0];
const shortSkill = (n: string) => n.split(" ")[0];

function Seg({ value, onChange, options }: { value: ProdPeriod; onChange: (v: ProdPeriod) => void; options: typeof PERIODS }) {
  return (
    <Segmented<ProdPeriod> label="Periodo" value={value} onChange={onChange} options={options} />
  );
}

function Avatar({ name, size = 38 }: { name: string; size?: number }) {
  return (
    <span style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-full border bg-line text-xs font-semibold">
      {initials(name)}
    </span>
  );
}

/** RF-18: Producción, igual al Design final. */
export function ProductionBoard({ data, tarifario, meId, embedded = false }: { data: ProductionData; tarifario: Skill[]; meId: string; embedded?: boolean }) {
  const [query, setQuery] = useState("");
  const [teamFilter, setTeamFilter] = useState<"todos" | "equipo" | "externos">("todos");
  const [teamPage, setTeamPage] = useState(1);
  const [order, setOrder] = useState<"actividad" | "nombre">("actividad");
  const [accessNotice, setAccessNotice] = useState<"last-admin" | "self" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEntryStagger(root, ".production-hours, .production-person", ".production-hours, .production-people");
  useHoverPriority(root, ".production-person, .production-hours, .production-control");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [period, setPeriod] = useState<ProdPeriod>("mes");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ProdPerson | null>(null);

  const periodWord = (p: ProdPeriod) => (p === "semana" ? "esta semana" : p === "mes" ? `en ${data.monthName}` : p === "3m" ? "en 3 meses" : `en ${data.year}`);
  const inPeriod = (p: ProdPeriod) => (i: DoneItem) => dayKey(i.doneAt) >= data.from[p];

  const completedBy = (p: ProdPeriod) => {
    const m = new Map<string, number>();
    for (const i of data.items.filter(inPeriod(p))) m.set(i.who, (m.get(i.who) ?? 0) + 1);
    return m;
  };
  const completed = useMemo(() => completedBy(period), [period, data]); // eslint-disable-line react-hooks/exhaustive-deps

  const ranked = data.people
    .map((p) => ({ p, h: completed.get(p.key) ?? 0 }))
    .filter((x) => x.h > 0)
    .sort((a, b) => b.h - a.h);
  const total = ranked.reduce((a, x) => a + x.h, 0);
  const shown = ranked.length > 5 ? [...ranked.slice(0, 4), { p: { key: "otros", name: `Otros ${ranked.length - 4}` } as ProdPerson, h: ranked.slice(4).reduce((a, x) => a + x.h, 0) }] : ranked;

  const people = data.people.filter((person) => person.key !== "admin").sort((a, b) => Number(b.active) - Number(a.active) || (completed.get(b.key) ?? 0) - (completed.get(a.key) ?? 0) || a.name.localeCompare(b.name));
  const filteredPeople = people.filter((person) =>
    (teamFilter === "todos" || person.kind === (teamFilter === "equipo" ? "usuario" : "externo")) &&
    normalizeText([person.name, person.phone].filter(Boolean).join(" ")).includes(normalizeText(query)),
  ).sort((a, b) => order === "nombre" ? a.name.localeCompare(b.name) : (completed.get(b.key) ?? 0) - (completed.get(a.key) ?? 0));
  const pageCount = Math.max(1, Math.ceil(filteredPeople.length / 10));
  const currentPage = Math.min(teamPage, pageCount);
  const shownPeople = filteredPeople.slice((currentPage - 1) * 10, currentPage * 10);
  const tagsOf = (p: ProdPerson) => {
    if (p.kind === "externo") return [...new Set(p.skills.map((c) => shortSkill(data.itemNames[c] ?? c)))].slice(0, 3);
    const cats = new Map<string, number>();
    for (const i of data.items.filter((i) => i.who === p.key)) cats.set(shortCat(i.category), (cats.get(shortCat(i.category)) ?? 0) + i.hours);
    return [...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
  };

  const applyAccess = (p: ProdPerson, v: boolean) =>
    start(async () => {
      const r = await (p.kind === "usuario" ? setRoles(p.id, v ? ["produccion"] : []) : setExternoActive(p.id, v));
      if (!r.ok) toast.error(r.error);
      router.refresh();
    });

  const toggleExt = (person: ProdPerson, active: boolean) => {
    if (!active && person.kind === "usuario") {
      const admins = data.people.filter((item) => item.key !== "admin" && item.kind === "usuario" && item.active && item.isAdmin);
      if (person.isAdmin && admins.length === 1) {
        setAccessNotice("last-admin");
        return;
      }
      if (person.id === meId) {
        setAccessNotice("self");
        return;
      }
    }
    applyAccess(person, active);
  };
  const open = data.people.find((p) => p.key === openKey) ?? null;

  return (
    <div ref={root} className="production-board payment-skin flex min-w-0 flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4 [&_*]:leading-[normal]">
        <div>
          {!embedded && <p className="font-mono text-[11px] text-muted">07 · Producción</p>}
          {!embedded && <h1 className="mt-2 mb-1 text-[30px] font-semibold tracking-[-0.025em]">Producción</h1>}
          <p className="text-sm text-muted">Quienes hacen los trabajos: el equipo con rol Producción y los externos, que no entran a la app.</p>
        </div>
        <button onClick={() => setAdding(true)} className="production-control fog-button press inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium whitespace-nowrap text-on-primary">
          + Agregar
        </button>
      </header>

      <section className="production-hours payment-block border bg-surface p-5 [&_*]:leading-[normal]">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium">ÍTEMS COMPLETADOS</h3>
            <p className="mt-[3px] text-xs text-muted">Cantidad de ítems que marcaron como completados {periodWord(period)}, aunque el trabajo siga abierto.</p>
          </div>
          <Seg value={period} onChange={setPeriod} options={PERIODS} />
        </div>
        {total > 0 ? (
          <>
            <div className="flex gap-0.5">
              {shown.map((x, i) => (
                <span
                  key={x.p.key}
                  title={`${x.p.name}: ${formatCompleted(x.h)}`}
                  className="grow-x h-7 first:rounded-l-md last:rounded-r-md"
                  style={{ flex: x.h, background: SHADES[i], "--i": i } as React.CSSProperties}
                />
              ))}
            </div>
            <div className="mt-2.5 flex gap-0.5">
              {shown.map((x, i) => (
                <div key={x.p.key} className="min-w-[88px] overflow-hidden" style={{ flex: x.h }}>
                  <p className="flex items-center gap-1.5 truncate text-[13px] whitespace-nowrap">
                    <span className="size-2 shrink-0 rounded-[2px]" style={{ background: SHADES[i] }} />
                    {x.p.name}
                  </p>
                  <p className="mt-[3px] font-mono text-[13px] whitespace-nowrap">
                    {formatCompleted(x.h)} <span className="text-muted">· {Math.round((x.h / total) * 100)}%</span>
                  </p>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="grid h-[72px] place-items-center rounded-md border border-dashed text-[13px] text-muted">Nadie marcó ítems como hechos {periodWord(period)}.</div>
        )}
      </section>

      {/* Tabla adaptada de la referencia Dotmira proporcionada por el usuario (AlgorizeTech). */}
      <section className="production-team payment-block min-w-0 border bg-surface p-5">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Equipo y externos <span className="ml-2 text-sm font-normal text-muted">{people.length}</span></h2>
          <label className="flex h-10 items-center gap-2 rounded-full bg-bg px-4 text-sm">
            <Search className="size-4 text-muted" />
            <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setTeamPage(1); }} placeholder="Buscar persona…" aria-label="Buscar persona" className="min-w-0 bg-transparent outline-none" />
          </label>
        </header>
        <Segmented label="Personas de producción" value={teamFilter} onChange={(value) => { setTeamFilter(value); setTeamPage(1); }} options={[
          { value: "todos", label: "Todos" }, { value: "equipo", label: "Equipo" }, { value: "externos", label: "Externos" },
        ]} />
        <div className="mt-4 overflow-x-auto">
          <table className="production-table w-full min-w-[760px] border-separate border-spacing-y-1 text-left text-sm">
            <thead><tr>
              <th scope="col"><button type="button" onClick={() => setOrder(order === "nombre" ? "actividad" : "nombre")}>Persona</button></th>
              <th scope="col" className="text-center">EN CURSO</th>
              <th scope="col" className="text-right"><button type="button" onClick={() => setOrder(order === "actividad" ? "nombre" : "actividad")}>ÍTEMS COMPLETADOS</button></th>
              <th scope="col" className="text-right">Acceso / actividad</th>
            </tr></thead>
            <tbody className="production-people">
              {shownPeople.map((person) => <tr key={person.key} className="production-person">
                <td><button type="button" className="flex items-center gap-3 text-left" onClick={() => setOpenKey(person.key)}>
                  <Avatar name={person.name} /><span><span className="block text-[15px] font-medium">{person.name}</span><span className="mt-1 block text-xs text-muted">{person.phone ? formatPhone(person.phone) : "Sin celular"}{person.kind === "externo" ? " · Externo" : person.isAdmin ? " · Admin" : " · Equipo"}</span></span>
                </button></td>
                <td className="text-center tabular-nums">{person.inProgress}</td>
                <td className="text-right text-base font-medium tabular-nums">{completed.get(person.key) ?? 0}</td>
                <td><span className="flex items-center justify-end gap-3"><span className="text-xs text-muted">{person.active ? "Activo" : "Inactivo"}</span><Switch on={person.active} disabled={pending} label={`Activo · ${person.name}`} onChange={(value) => toggleExt(person, value)} /></span></td>
              </tr>)}
              {!shownPeople.length && <tr><td colSpan={4} className="py-10 text-center text-muted">No hay personas con estos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
        <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted"><span>{filteredPeople.length} personas · ÍTEMS COMPLETADOS {periodWord(period)}</span><ServicePagination count={pageCount} page={currentPage} onPageChange={setTeamPage} /></footer>
      </section>
      <D.Root open={!!accessNotice} onOpenChange={(value) => { if (!value) setAccessNotice(null); }}>
        <D.Portal>
          <D.Overlay className="overlay fixed inset-0 z-[60] bg-scrim backdrop-blur-[3px]" />
          <JobDialogSurface aria-describedby="production-access-notice" className="notice-shake modal fixed top-1/2 left-1/2 z-[60] w-[calc(100vw-24px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 border p-6 focus:outline-none">
            <D.Title className="text-[22px] font-semibold tracking-tight">{accessNotice === "self" ? "¿Quieres desactivar tu acceso?" : "Este rol está protegido"}</D.Title>
            <D.Description id="production-access-notice" className="mt-3 text-[15px] leading-relaxed text-fg-2">
              {accessNotice === "self" ? "Se apagarán todos tus roles y perderás el acceso a la aplicación. Otro administrador tendrá que volver a habilitarte." : "Asigna el rol Admin a otra persona antes de desactivar al único administrador."}
            </D.Description>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <D.Close autoFocus className="rounded-lg border bg-surface px-4 py-2.5 text-sm font-medium">{accessNotice === "self" ? "Conservar mi acceso" : "Entendido"}</D.Close>
              {accessNotice === "self" && <button type="button" disabled={pending} className="rounded-lg border border-danger-line bg-danger-soft px-4 py-2.5 text-sm font-medium text-danger" onClick={() => {
                const person = data.people.find((item) => item.kind === "usuario" && item.id === meId);
                setAccessNotice(null);
                if (person) applyAccess(person, false);
              }}>Sí, desactivar mi acceso</button>}
            </div>
          </JobDialogSurface>
        </D.Portal>
      </D.Root>
      <DialogRoot open={!!open} onOpenChange={(v) => !v && setOpenKey(null)}>
        {open && (
          <PersonSheet
            p={open}
            data={data}
            tags={tagsOf(open)}
            completedBy={completedBy}
            periodWord={periodWord}
            pending={pending}
            onToggle={(v) => toggleExt(open, v)}
            onEdit={() => {
              setOpenKey(null);
              if (open.kind === "usuario") router.push("/equipo?vista=accesos");
              else setEditing(open);
            }}
          />
        )}
      </DialogRoot>

      <DialogRoot open={adding || !!editing} onOpenChange={(v) => !v && (setAdding(false), setEditing(null))}>
        {(adding || editing) && (
          <AddSheet
            key={editing?.key ?? "nuevo"}
            editing={editing}
            tarifario={tarifario}
            itemNames={data.itemNames}
            onDone={() => {
              setAdding(false);
              setEditing(null);
              router.refresh();
            }}
          />
        )}
      </DialogRoot>
    </div>
  );
}

/* ---------- Ficha de la persona ---------- */

function PersonSheet({
  p,
  data,
  tags,
  completedBy,
  periodWord,
  pending,
  onToggle,
  onEdit,
}: {
  p: ProdPerson;
  data: ProductionData;
  tags: string[];
  completedBy: (p: ProdPeriod) => Map<string, number>;
  periodWord: (p: ProdPeriod) => string;
  pending: boolean;
  onToggle: (v: boolean) => void;
  onEdit: () => void;
}) {
  const [period, setPeriod] = useState<ProdPeriod>("mes");
  const map = completedBy(period);
  const rank = [...map.entries()].sort((a, b) => b[1] - a[1]);
  const pos = rank.findIndex(([k]) => k === p.key);
  const items = data.items.filter((i) => i.who === p.key && dayKey(i.doneAt) >= data.from[period]).sort((a, b) => b.doneAt.localeCompare(a.doneAt));
  const day = (iso: string) => `${WEEKDAYS[new Date(`${dayKey(iso)}T12:00:00Z`).getUTCDay()]} ${Number(dayKey(iso).slice(8))}`;

  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
      <JobDialogSurface aria-describedby="person-detail-description" className="production-person-dialog modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[calc(100vw-24px)] max-w-[760px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden border focus:outline-none">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={p.name} size={48} />
            <div className="min-w-0">
              <D.Title className="text-[24px] font-semibold tracking-tight">{p.name}</D.Title>
              <D.Description id="person-detail-description" className="mt-1 text-[13px] text-muted">{[p.phone ? formatPhone(p.phone) : null, p.kind === "externo" ? "Externo" : "Equipo", tags.join(", ")].filter(Boolean).join(" · ")}</D.Description>
            </div>
          </div>
          <D.Close aria-label="Cerrar" className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover"><X className="size-4" /></D.Close>
        </header>      <div className="scroll-thin flex min-h-0 flex-col gap-5 overflow-y-auto p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-[11px] text-muted">Lo que hizo</p>
          <Seg value={period} onChange={setPeriod} options={PERIODS.filter((x) => x.value !== "semana")} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            ["ÍTEMS COMPLETADOS", String(map.get(p.key) ?? 0)],
            ["PUESTO", pos >= 0 ? `${pos + 1}.º de ${rank.length}` : "—"],
            ["EN CURSO", String(p.inProgress)],
          ].map(([k, v]) => (
            <div key={k} className="payment-block border bg-surface p-4">
              <p className="text-xs text-muted">{k}</p>
              <p className="mt-2 text-[22px] font-medium tabular-nums">{v}</p>
            </div>
          ))}
        </div>
        {p.note && <p className="rounded-md border border-line px-3 py-2 text-[13px] text-muted">{p.note}</p>}
        <div>
          <p className="font-mono text-[11px] text-muted">Ítems hechos {periodWord(period)}</p>
          <div className="mt-3 flex flex-col gap-2">
            {items.length === 0 && <p className="border-t border-line py-3 text-[13px] text-muted">Todavía no marcó ítems como hechos.</p>}
            {items.map((i) => (
              <Link key={i.id} href={`/trabajos/${i.jobCode}`} className="production-detail-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl border border-line bg-surface px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium">{i.name}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-muted">
                    {i.jobCode} · {fmtH(i.hours)}
                  </p>
                </div>
                <span className="font-mono text-xs whitespace-nowrap text-muted">{day(i.doneAt)}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
        <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-line px-6 py-4">
          <span className="flex items-center gap-3 text-sm text-muted"><Switch on={p.active} disabled={pending} onChange={onToggle} label={`Activo · ${p.name}`} />{p.active ? "Activo" : "Inactivo"}</span>
          <button type="button" onClick={onEdit} className="rounded-lg border bg-surface px-4 py-2.5 text-sm font-medium">Editar</button>
        </footer>
      </JobDialogSurface>
    </D.Portal>
  );
}

/* ---------- + Agregar (del estudio o externo) ---------- */

const ROLE_CHIPS: { role: Role; label: string }[] = [
  { role: "produccion", label: "Producción" },
  { role: "empleado", label: "Empleado" },
  { role: "admin", label: "Admin" },
];

const ROLE_HINTS: Record<Role, string> = {
  produccion: "Todo lo de Empleado, y toma trabajos",
  empleado: "Registra y sigue trabajos, clientes y pagos",
  admin: "Todo, incluida la administración",
};

function AddSheet({ editing, tarifario, itemNames, onDone }: { editing: ProdPerson | null; tarifario: Skill[]; itemNames: Record<string, string>; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<"estudio" | "externo">(editing ? "externo" : "estudio");
  const [name, setName] = useState(editing?.name ?? "");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState(editing?.phone ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [roles, setRoles] = useState<Role[]>(["produccion"]);
  const [skills, setSkills] = useState<string[]>(editing?.skills ?? []);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [room, setRoom] = useState({ up: false, max: 320 });
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const t = normalizeText(q);
    if (!t) return [];
    return tarifario
      .filter((s) => !skills.includes(s.code) && (normalizeText(s.code).startsWith(t) || normalizeText(s.name).includes(t) || normalizeText(s.categoryName).includes(t)))
      .slice(0, 6);
  }, [q, tarifario, skills]);
  const listShown = listOpen && results.length > 0;

  // Buscadores con lista flotante (skill diseño-web): la lista flota sobre la ventana, abre hacia donde
  // hay espacio dentro del cuerpo con scroll y nunca lo alarga; se cierra con Esc o clic fuera.
  useLayoutEffect(() => {
    const wrap = searchRef.current;
    const body = wrap?.closest(".scroll-thin");
    if (!listShown || !wrap || !body) return;
    const place = () => {
      const w = wrap.getBoundingClientRect();
      const b = body.getBoundingClientRect();
      const cap = Math.min(320, window.innerHeight * 0.45);
      const below = b.bottom - w.bottom - 14;
      const above = w.top - b.top - 14;
      const up = below < Math.min(cap, 200) && above > below;
      setRoom({ up, max: Math.max(120, Math.min(cap, up ? above : below)) });
    };
    place();
    const close = (event: PointerEvent) => { if (!wrap.contains(event.target as Node)) setListOpen(false); };
    body.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", close);
    return () => {
      body.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", close);
    };
  }, [listShown, results.length, skills.length]);

  const toggleRole = (r: Role) =>
    setRoles((prev) => {
      if (r === "admin") return prev.includes("admin") ? ["produccion"] : ["admin"];
      const base = prev.filter((x) => x !== "admin");
      const next = base.includes(r) ? base.filter((x) => x !== r) : [...base, r];
      return next.length ? next : prev;
    });
  const pick = (code: string) => {
    setSkills((s) => [...s, code]);
    setQ("");
    setHi(0);
    setListOpen(false);
  };

  const save = () =>
    start(async () => {
      const r =
        tab === "estudio"
          ? await grantAccess({ name, email, phone, roles })
          : editing
            ? await updateExterno(editing.id, { name, phone, note, skills })
            : await createExterno({ name, phone, note, skills });
      if (!r.ok) return void toast.error(r.error);
      toast.success(editing ? "Cambios guardados." : tab === "estudio" ? `${name || email} ya puede entrar.` : `${name} ya aparece al encargar trabajos.`);
      onDone();
    });

  // Mark, 18/12: estilo Apple de antes del vidrio (listas agrupadas tipo Ajustes). Cada grupo es una
  // casilla de 16px con filas de 44px mínimo, separadas por una línea fina que empieza tras el margen.
  const inputCls = "min-w-0 flex-1 self-stretch bg-transparent text-[15px] outline-none placeholder:text-faint";
  const sub =
    tab === "estudio"
      ? [email || "correo@gmail.com"]
      : [phone ? formatPhone(phone) : null, skills.map((c) => shortSkill(itemNames[c] ?? c)).join(", ") || null].filter(Boolean);
  const isAdmin = roles.includes("admin");
  const canSave = !pending && name.trim().length >= 2 && (tab === "externo" || !!email);

  return (
    <D.Portal>
      <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[2px]" />
      <JobDialogSurface onEscapeKeyDown={(e) => { if (listShown) { e.preventDefault(); setListOpen(false); } }} aria-describedby="production-add-description" className="production-sheet production-add-dialog modal fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden border bg-side focus:outline-none [&_*]:leading-[normal]">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div className="min-w-0">
            <p className="mb-1 text-[13px] text-muted">{editing ? "07 · Producción · editar" : "07 · Producción · nuevo"}</p>
            <D.Title className="text-[24px] font-semibold tracking-tight">{editing ? `Editar a ${editing.name}` : "Agregar a Producción"}</D.Title>
            <D.Description id="production-add-description" className="sr-only">Datos de la persona que hace trabajos para el estudio.</D.Description>
          </div>
          <D.Close aria-label="Cerrar" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover sm:size-9"><X className="size-4" /></D.Close>
        </header>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <form onSubmit={(e) => (e.preventDefault(), canSave && save())} className="flex flex-col gap-6 py-1">
        {!editing && (
          <Segmented label="Tipo de colaborador" value={tab} onChange={setTab} className="w-full" options={[
            { value: "estudio", label: "Del estudio · con cuenta" },
            { value: "externo", label: "Externo · sin acceso" },
          ]} />
        )}

        <div key={tab} className="prod-swap flex flex-col gap-6">
          <section>
            <div className="prod-group">
              <label className="prod-row">
                <span className="prod-label">Nombre</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre y apellido" className={inputCls} autoFocus required />
              </label>
              {tab === "estudio" && (
                <label className="prod-row">
                  <span className="prod-label">Gmail</span>
                  <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="correo@gmail.com" className={inputCls} />
                </label>
              )}
              <label className="prod-row">
                <span className="prod-label">Celular</span>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="Opcional" className={inputCls} />
                {tab === "externo" && <MessageCircle aria-hidden className="size-4 shrink-0 text-faint" />}
              </label>
            </div>
            <p className="prod-foot">
              {tab === "estudio"
                ? "Entra a la app con su Gmail. Podrá entrar en cuanto guardes."
                : "Es de fuera del estudio y no entra a la app. Quien le encarga un trabajo lo sigue por él."}
            </p>
          </section>

          {tab === "estudio" ? (
            <section>
              <h3 className="prod-head">Roles</h3>
              <div className="prod-group">
                {ROLE_CHIPS.map((c) => {
                  const implied = c.role !== "admin" && isAdmin;
                  const on = roles.includes(c.role) || implied;
                  return (
                    <div key={c.role} className="prod-row py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-[15px]", on ? "font-medium text-fg" : "text-fg-2")}>{c.label}</span>
                        <span className="mt-0.5 block text-[13px] text-muted">{ROLE_HINTS[c.role]}</span>
                      </span>
                      <Switch on={on} implied={implied} onChange={() => toggleRole(c.role)} onBlocked={() => toast("Admin ya incluye este rol.")} label={c.label} />
                    </div>
                  );
                })}
              </div>
              <p className="prod-foot">Puede tener varios. Solo Producción puede tomar trabajos.</p>
            </section>
          ) : (
            <>
              <section>
                <h3 className="prod-head">Qué hace</h3>
                <div ref={searchRef} className="relative">
                  <div className="prod-group">
                    {skills.length > 0 && (
                      <div className="prod-row flex-wrap gap-1.5 py-2.5">
                        {skills.map((c) => (
                          <span key={c} className="pop-in inline-flex h-8 max-w-full min-w-0 items-center gap-[7px] rounded-lg bg-hover pr-1 pl-2.5 text-[13px] whitespace-nowrap">
                            <span className="shrink-0 font-mono text-[11px] text-muted">{c}</span>
                            <span className="min-w-0 truncate">{itemNames[c] ?? c}</span>
                            <button type="button" aria-label={`Quitar ${c}`} onClick={() => setSkills((s) => s.filter((x) => x !== c))} className="grid size-6 place-items-center rounded-md text-faint hover-fine:hover:text-fg">
                              <X className="size-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <label className="prod-row">
                      <Search aria-hidden className="size-4 shrink-0 text-faint" />
                      <input
                        ref={searchInput}
                        value={q}
                        onChange={(e) => (setQ(e.target.value), setHi(0), setListOpen(true))}
                        onFocus={() => setListOpen(true)}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowDown") { e.preventDefault(); setListOpen(true); setHi((h) => Math.min(h + 1, results.length - 1)); }
                          if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
                          if (e.key === "Enter" && listShown && results[hi]) { e.preventDefault(); pick(results[hi].code); }
                        }}
                        placeholder="Buscar en el tarifario"
                        aria-label="Buscar en el tarifario"
                        role="combobox"
                        aria-expanded={listShown}
                        aria-controls="production-skill-results"
                        aria-activedescendant={listShown && results[hi] ? `production-skill-${results[hi].code}` : undefined}
                        className={inputCls}
                      />
                      {listShown && (
                        <button type="button" aria-label="Cerrar la lista" onMouseDown={(e) => e.preventDefault()} onClick={() => setListOpen(false)} className="-mr-2 grid size-9 shrink-0 place-items-center rounded-lg text-muted hover-fine:hover:text-fg">
                          <ChevronUp className="size-4" />
                        </button>
                      )}
                    </label>
                  </div>
                  {listShown && (
                    <div
                      id="production-skill-results"
                      role="listbox"
                      aria-label="Resultados del tarifario"
                      style={{ maxHeight: room.max }}
                      className={cn(
                        "payment-results prod-results pop-in absolute right-0 left-0 z-20 overflow-y-auto rounded-2xl border bg-surface",
                        room.up ? "bottom-[calc(100%+6px)] origin-bottom" : "top-[calc(100%+6px)] origin-top",
                      )}
                    >
                      {results.map((s, i) => (
                        <button
                          key={s.code}
                          id={`production-skill-${s.code}`}
                          type="button"
                          role="option"
                          aria-selected={i === hi}
                          data-active={i === hi ? "" : undefined}
                          tabIndex={-1}
                          onMouseEnter={() => setHi(i)}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => pick(s.code)}
                          className="row grid w-full grid-cols-[60px_minmax(0,1fr)] items-center gap-x-2.5 rounded-[10px] px-3.5 py-2.5 text-left"
                        >
                          <span className="font-mono text-[11px] text-muted">{s.code}</span>
                          <span className="min-w-0">
                            <span className="block text-[14px] text-fg">{s.name}</span>
                            <span className="mt-0.5 block truncate text-[12px] text-muted">{s.categoryName}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <p className="prod-foot">Opcional. Sirve para sugerirlo al encargar un trabajo.</p>
              </section>
              <section>
                <h3 className="prod-head">Nota</h3>
                <div className="prod-group">
                  <label className="prod-row py-3">
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} aria-label="Nota" placeholder="Opcional. Ej.: trabaja desde casa, entrega los lunes" className="min-h-12 w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-faint" />
                  </label>
                </div>
              </section>
            </>
          )}

          <section>
            <h3 className="prod-head">Así se verá</h3>
            <div className="prod-group">
              <div className="prod-row gap-3 py-3">
                <Avatar name={name || "?"} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[15px] font-medium">
                    <span className="truncate">{name || "Nombre"}</span>
                    <span className="text-[13px] font-normal text-muted">
                      {tab === "estudio" ? `${isAdmin ? "Admin" : roles.includes("produccion") ? "Producción" : "Empleado"} · con cuenta` : "Externo · sin acceso"}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-muted">{sub.join(" · ") || "—"}</span>
                </span>
                <span className="shrink-0 text-[13px] text-muted tabular-nums">{editing ? `${editing.inProgress} en curso` : "0 en curso"}</span>
              </div>
            </div>
          </section>
        </div>
        <button type="submit" hidden />
      </form>
        </div>
        <footer className="shrink-0 border-t border-line px-6 py-4">
          <div className="flex w-full items-center gap-2">
          <button onClick={onDone} className="prod-action press inline-flex h-11 items-center rounded-[10px] border bg-surface px-4 text-[15px] font-medium sm:h-9 sm:text-sm">
            Cancelar
          </button>
          <span className="flex-1" />
          <button onClick={save} disabled={!canSave} className="prod-action fog-button press inline-flex h-11 items-center rounded-[10px] border px-5 text-[15px] font-semibold text-on-primary disabled:opacity-45 sm:h-9 sm:text-sm">
            {pending ? "Guardando…" : "Guardar"}
          </button>
        </div>
        </footer>
      </JobDialogSurface>
    </D.Portal>
  );
}

