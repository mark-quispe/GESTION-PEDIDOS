"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Lock, Mail, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import { grantAccess, setRoles, updateUser } from "@/actions/users";
import type { Role } from "@/db/schema";
import { formatPhone, initials } from "@/lib/domain";
import { dayKey, timeAgo, todayLima } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { UserRoleSwitch as Switch } from "./user-role-switch";
import * as D from "@radix-ui/react-dialog";
import { JobDialogSurface } from "@/components/jobs/job-dialog-surface";
import { RevokeAccessButton } from "./revoke-access-button";

import { useEntryStagger } from "@/lib/use-entry-stagger";
import "../jobs/payment-skin.css";
import "./users-board.css";

export type UserRow = { id: string; name: string; email: string; phone: string | null; roles: Role[]; active: boolean; lastLoginAt: string | null; createdAt: string };

const ROLE_COLS: { role: Role; label: string }[] = [
  { role: "empleado", label: "Empleado" },
  { role: "produccion", label: "Producción" },
  { role: "admin", label: "Admin" },
];

const COLS = "users-columns";

/** Usuarios (RF-04), igual al Design final «Usuarios · roles con interruptores». */
export function UsersBoard({ rows, meId }: { rows: UserRow[]; meId: string }) {
  const router = useRouter();
  const [selfAdminChange, setSelfAdminChange] = useState<UserRow | null>(null);
  const [roleNotice, setRoleNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEntryStagger(root, ".payment-block, .users-row", ".payment-block");
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [newRoles, setNewRoles] = useState<Role[]>(["empleado"]);
  // Mark, 18/12: quien no tiene acceso va al final y apagado; al quitarlo o devolverlo, la fila se desliza a su lugar.
  const active = [...rows].sort((a, b) => Number(b.active) - Number(a.active));
  const reduced = useReducedMotion();
  const admins = rows.filter((r) => r.active && r.roles.includes("admin"));

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else toast.success(ok);
      router.refresh();
    });

  const toggleNew = (role: Role) =>
    setNewRoles((prev) => {
      if (role === "admin") return prev.includes("admin") ? ["empleado"] : ["admin"];
      const base = prev.filter((r) => r !== "admin");
      const next = base.includes(role) ? base.filter((r) => r !== role) : [...base, role];
      return next.length ? next : prev;
    });

  const toggleUser = (u: UserRow, role: Role) => {
    if (u.id === meId && u.roles.includes("admin")) {
      setSelfAdminChange(u);
      return;
    }
    let next: Role[];
    if (role === "admin") next = u.active && u.roles.includes("admin") ? [] : ["admin"];
    else {
      const base = u.active ? u.roles.filter((r) => r !== "admin") : [];
      next = base.includes(role) ? base.filter((r) => r !== role) : [...base, role];
      
    }
    run(() => setRoles(u.id, next), "Roles actualizados.");
  };

  return (
    <div ref={root} className="users-board payment-skin grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_330px] [&_*]:leading-[normal]">
      <div className="flex min-w-0 flex-col gap-4">
        <section className="payment-block flex flex-col gap-4 rounded-xl border bg-surface p-5">
          <div>
            <h3 className="text-lg font-semibold">Dar acceso</h3>
            <p className="mt-1 text-[13px] text-muted">La persona entra con ese Gmail. Solo los correos de esta lista pueden entrar.</p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(() => grantAccess({ email, roles: newRoles }), `${email} ya puede entrar.`);
              setEmail("");
            }}
            className="grid items-center gap-2.5 users-access-form"
          >
            <label className="flex h-10 items-center gap-2.5 rounded-md border bg-bg px-3 text-sm focus-within:border-muted">
              <Mail className="size-4 text-faint" />
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="correo@gmail.com" aria-label="Correo" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint" />
            </label>
            <span className="inline-flex flex-wrap gap-x-4 gap-y-2">
              {ROLE_COLS.map((c) => {
                const on = newRoles.includes(c.role) || (c.role !== "admin" && newRoles.includes("admin"));
                return (
                  <label key={c.role} className={cn("inline-flex items-center gap-2 text-[13px] whitespace-nowrap", on ? "text-fg" : "text-muted")}>
                    <Switch on={on} implied={c.role !== "admin" && newRoles.includes("admin")} onChange={() => toggleNew(c.role)} label={c.label} />
                    {c.label}
                  </label>
                );
              })}
            </span>
            <button type="submit" disabled={pending} className="fog-button press h-10 rounded-md border px-4 text-sm font-medium text-on-primary disabled:opacity-45">
              Dar acceso
            </button>
          </form>
        </section>

        <section className="payment-block rounded-xl border bg-surface">
          <div className={cn("users-head grid gap-4 px-[18px] py-3.5 text-[14px] font-semibold text-fg-2", COLS)}>
            <span>Personas · {rows.length}</span>
            <span className="grid grid-cols-[1fr_1.25fr_1fr] gap-2 text-center">
              {ROLE_COLS.map((c) => (
                <span key={c.role}>{c.label}</span>
              ))}
            </span>
            <span>Estado</span>
            <span />
          </div>
          {active.map((u) => {
            const isAdmin = u.active && u.roles.includes("admin");
            const lastAdmin = isAdmin && admins.length === 1;
            return (
              <motion.div
                key={u.id}
                layout="position"
                transition={reduced ? { duration: 0 } : { duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
                data-off={u.active ? undefined : ""}
                className={cn("users-row grid items-center gap-4 border-t border-line px-[18px] py-3", COLS)}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-[34px] shrink-0 place-items-center rounded-full border bg-line text-[11px] font-semibold">{initials(u.name)}</span>
                  <div className="min-w-0">
                    <p className="wrap-anywhere text-[15px] font-medium">
                      {u.name}
                      {u.id === meId && <span className="ml-1 text-xs font-normal text-muted">tú</span>}
                    </p>
                    <p className="mt-0.5 wrap-anywhere text-[13px] text-muted">
                      {u.email}
                      {u.phone && <span className="text-faint"> · {formatPhone(u.phone)}</span>}
                    </p>
                  </div>
                </div>
                <span className="grid grid-cols-[1fr_1.25fr_1fr] items-center gap-2">
                  {ROLE_COLS.map((c) => {
                    const on = u.active && (u.roles.includes(c.role) || (c.role !== "admin" && isAdmin));
                    return (
                      <span key={c.role} className="grid place-items-center">
                        <span className="users-role-label text-xs text-muted">{c.label}</span>
                        <Switch
                          on={on}
                          implied={c.role !== "admin" && isAdmin}
                          disabled={pending || (c.role !== "admin" && isAdmin) || (c.role === "admin" && lastAdmin)}
                          onBlocked={!pending ? () => setRoleNotice(c.role === "admin" ? "Asigna el rol Admin a otra persona antes de desactivar al único administrador." : "Admin incluye los permisos de Empleado y Producción. Para cambiarlos por separado, primero desactiva el rol Admin.") : undefined}
                          onChange={() => toggleUser(u, c.role)}
                          label={`${c.label} · ${u.name}`}
                        />
                      </span>
                    );
                  })}
                </span>
                <span className="inline-flex items-center gap-2 text-[13px]">
                  <span className={cn("size-[7px] shrink-0 rounded-full", !u.active ? "bg-faint" : u.lastLoginAt ? "bg-success" : "border-[1.5px] border-warning")} />
                  <span className="flex flex-col">
                    <span>{!u.active ? "Sin acceso" : u.lastLoginAt ? "Activo" : "Aún no entra"}</span>
                    <span className="font-mono text-[11px] text-muted">
                      {u.lastLoginAt ? (u.id === meId ? "ahora" : timeAgo(u.lastLoginAt)) : `autorizad${u.name.trim().endsWith("a") ? "a" : "o"} ${dayKey(u.createdAt) === todayLima() ? "hoy" : timeAgo(u.createdAt)}`}
                    </span>
                  </span>
                </span>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setEditing(u)} disabled={pending} aria-label={`Editar a ${u.name}`} title="Editar correo y celular" className="users-edit press grid size-10 shrink-0 place-items-center rounded-full border bg-surface text-muted hover:text-fg disabled:opacity-45">
                    <Pencil className="size-4" />
                  </button>
                  {lastAdmin ? (
                    <span tabIndex={0} aria-describedby={`admin-info-${u.id}`} className="users-admin-info inline-flex items-center gap-1.5 text-xs text-faint">
                      <Lock className="size-3" /> Único admin<span id={`admin-info-${u.id}`} role="tooltip" className="users-admin-tooltip">Asigna otro administrador para poder quitar este acceso.</span>
                    </span>
                  ) : (
                    u.active && u.id !== meId && (
                      <RevokeAccessButton userId={u.id} name={u.name} disabled={pending} />
                    )
                  )}
                </div>
              </motion.div>
            );
          })}
        </section>
        <p className="text-xs !leading-[1.5] text-faint">
          Para quitar el acceso, mantén presionado el botón 2 segundos. No borra nada: lo que esa persona registró se queda con su nombre. Quien no tiene acceso queda al final; desde Editar se puede borrar y pasa a Eliminados. Admin incluye todo, por eso al activarlo los otros dos quedan marcados en gris. Puede haber más de un admin; el último no se puede quitar.
        </p>
      </div>

      <RolesTable />
      <EditUserDialog user={editing} isMe={editing?.id === meId} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} />
      <D.Root open={!!selfAdminChange} onOpenChange={(open) => { if (!open) setSelfAdminChange(null); }}>
        <D.Portal>
          <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
          <JobDialogSurface aria-describedby="self-admin-description" className="notice-shake modal fixed top-1/2 left-1/2 z-50 w-[calc(100vw-24px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 border p-6 focus:outline-none">
            <div className="mb-5 flex items-center justify-between gap-4">
              <span className="grid size-12 place-items-center rounded-xl border bg-surface text-fg-2"><Lock className="size-6" strokeWidth={1.8} /></span>
              <D.Close aria-label="Cerrar" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-hover"><X className="size-4" /></D.Close>
            </div>
            <D.Title className="text-[22px] font-semibold tracking-tight">¿Quieres quitarte el rol Admin?</D.Title>
            <D.Description id="self-admin-description" className="mt-3 text-[15px] leading-relaxed text-fg-2">
              Quedarás sin roles ni acceso a la aplicación. Para recuperar el rol Admin, otro administrador tendrá que asignártelo.
            </D.Description>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <D.Close autoFocus className="rounded-lg border bg-surface px-4 py-2.5 text-sm font-medium">Conservar Admin</D.Close>
              <button type="button" disabled={pending} className="rounded-lg border border-danger-line bg-danger-soft px-4 py-2.5 text-sm font-medium text-danger disabled:opacity-50" onClick={() => {
                if (!selfAdminChange) return;
                const userId = selfAdminChange.id;
                setSelfAdminChange(null);
                run(() => setRoles(userId, []), "Se desactivaron tus roles y tu acceso.");
              }}>Sí, quitarme Admin</button>
            </div>
          </JobDialogSurface>
        </D.Portal>
      </D.Root>      <D.Root open={!!roleNotice} onOpenChange={(open) => { if (!open) setRoleNotice(null); }}>
        <D.Portal>
          <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
          <JobDialogSurface aria-describedby="role-notice-description" className="notice-shake modal fixed top-1/2 left-1/2 z-50 w-[calc(100vw-24px)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 border p-6 focus:outline-none">
            <div className="mb-5 flex items-center justify-between gap-4">
              <span className="grid size-12 place-items-center rounded-xl border bg-surface text-fg-2"><Lock className="size-6" strokeWidth={1.8} /></span>
              <D.Close aria-label="Cerrar" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-hover"><X className="size-4" /></D.Close>
            </div>
            <D.Title className="text-[22px] font-semibold tracking-tight">Este rol está protegido</D.Title>
            <D.Description id="role-notice-description" className="mt-3 text-[15px] leading-relaxed text-fg-2">{roleNotice}</D.Description>
            <div className="mt-6 flex justify-end">
              <D.Close className="fog-button rounded-lg border px-5 py-2.5 text-sm font-medium">Entendido</D.Close>
            </div>
          </JobDialogSurface>
        </D.Portal>
      </D.Root>
    </div>
  );
}

/** RF-04: editar nombre, Gmail y celular. Si es tu propio correo, pide confirmar. */
function EditUserDialog({ user, isMe, onClose, onSaved }: { user: UserRow | null; isMe: boolean; onClose: () => void; onSaved: () => void }) {
  return (
    <D.Root open={!!user} onOpenChange={(open) => { if (!open) onClose(); }}>
      <D.Portal>
        <D.Overlay className="overlay fixed inset-0 z-50 bg-scrim backdrop-blur-[3px]" />
        <JobDialogSurface aria-describedby="edit-user-description" className="modal fixed top-1/2 left-1/2 z-50 w-[calc(100vw-24px)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 border p-6 focus:outline-none">
          {user && <EditUserForm key={user.id} user={user} isMe={isMe} onSaved={onSaved} />}
        </JobDialogSurface>
      </D.Portal>
    </D.Root>
  );
}

function EditUserForm({ user, isMe, onSaved }: { user: UserRow; isMe: boolean; onSaved: () => void }) {
  const [pending, start] = useTransition();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState(user.phone ? formatPhone(user.phone) : "");
  const [confirmSelf, setConfirmSelf] = useState(false);
  const ownEmailChange = isMe && email.trim().toLowerCase() !== user.email;
  const inputCls = "h-10 w-full rounded-md border bg-bg px-3 text-sm outline-none placeholder:text-faint focus:border-muted";
  const label = (t: string, hint?: string) => (
    <span className="mb-1.5 flex justify-between text-[13px] text-muted">
      <span>{t}</span>
      {hint && <span className="font-mono text-[11px] text-faint">{hint}</span>}
    </span>
  );
  const save = () => {
    if (ownEmailChange && !confirmSelf) return setConfirmSelf(true);
    start(async () => {
      const r = await updateUser(user.id, { name, email, phone });
      if (!r.ok) return void toast.error(r.error);
      toast.success(ownEmailChange ? "Correo cambiado. La próxima vez entra con el nuevo Gmail." : "Cambios guardados.");
      onSaved();
    });
  };
  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <D.Title className="text-[22px] font-semibold tracking-tight">Editar a {user.name}</D.Title>
          <D.Description id="edit-user-description" className="mt-1 text-[13px] text-muted">El Gmail es el que usa para entrar a la app.</D.Description>
        </div>
        <D.Close aria-label="Cerrar" className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover"><X className="size-4" /></D.Close>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-4">
        <label className="block">
          {label("Nombre")}
          <input value={name} onChange={(e) => setName(e.target.value)} required className={inputCls} />
        </label>
        <label className="block">
          {label("Gmail")}
          <input value={email} onChange={(e) => { setEmail(e.target.value); setConfirmSelf(false); }} type="email" required autoComplete="off" placeholder="correo@gmail.com" className={inputCls} />
        </label>
        <label className="block">
          {label("Celular", "opcional")}
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="off" placeholder="987 654 321" className={inputCls} />
        </label>
        {ownEmailChange && (
          <p role="alert" className={cn("rounded-lg border px-3 py-2.5 text-[13px] !leading-[1.5]", confirmSelf ? "border-warning-line bg-warning-soft text-fg" : "border-line bg-bg text-fg-2")}>
            Es tu propio correo: la próxima vez tendrás que entrar con <b className="font-semibold">{email.trim().toLowerCase()}</b>. Revisa que esté bien escrito.
            {confirmSelf && " Pulsa otra vez para confirmar."}
          </p>
        )}
        <div className="mt-1 flex justify-end gap-2">
          <D.Close type="button" className="rounded-lg border bg-surface px-4 py-2.5 text-sm font-medium">Cancelar</D.Close>
          <button type="submit" disabled={pending || name.trim().length < 2 || !email.trim()} className="fog-button press rounded-lg border px-5 py-2.5 text-sm font-medium text-on-primary disabled:opacity-45">
            {confirmSelf ? "Sí, cambiar mi correo" : pending ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
      {!user.active && !isMe && (
        <div className="users-board users-delete mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="min-w-0 flex-1 basis-[180px] text-[13px] !leading-[1.45] text-muted">Ya no tiene acceso. Al borrar a {user.name}, pasa a Eliminados; lo que registró sigue a su nombre.</p>
          <RevokeAccessButton mode="delete" userId={user.id} name={user.name} disabled={pending} onDone={onSaved} />
        </div>
      )}
    </>
  );
}

/** «Qué puede cada rol» (tabla 2.1 de los requerimientos v0.9). */
function RolesTable() {
  const rows: [string, boolean, boolean, boolean][] = [
    ["Ver trabajos, clientes y precios", true, true, true],
    ["Registrar clientes, trabajos y pagos", true, true, true],
    ["Tomar y soltar trabajos", true, false, true],
    ["Encargar un trabajo a un externo", true, true, true],
    ["Marcar En proceso y Terminado", true, true, true],
    ["Subir y ver archivos", true, true, true],
    ["Revisar, corregir o anular pagos", true, false, false],
    ["Editar trabajos cerrados", true, false, false],
    ["Usuarios, historial, datos y Drive", true, false, false],
  ];
  return (
    <section className="payment-block rounded-xl border bg-surface px-5 py-4">
      <h3 className="mb-1 text-base font-semibold">Qué puede cada rol</h3>
      <p className="mb-2.5 text-xs !leading-[1.45] text-muted">Con dos roles se suman los permisos.</p>
      <div className="grid grid-cols-[minmax(0,1fr)_40px_40px_40px] items-center gap-x-1.5 text-[13px]">
        <span />
        {["Admin", "Empl.", "Prod."].map((h) => (
          <span key={h} className="pb-1.5 text-center font-mono text-[10px] text-muted">
            {h}
          </span>
        ))}
        {rows.map(([label, a, e, p]) => (
          <Row key={label} label={label} cells={[a, e, p]} />
        ))}
      </div>
      <p className="mt-3 text-xs text-faint">Nadie pone a otra persona del estudio como responsable: los trabajos van a Por tomar.</p>
    </section>
  );
}

function Row({ label, cells }: { label: string; cells: boolean[] }) {
  return (
    <>
      <span className="border-t border-line py-2 text-fg-2">{label}</span>
      {cells.map((c, i) => (
        <span key={i} className="grid place-items-center border-t border-line py-2">
          {c ? <Check className="size-3.5 text-fg" strokeWidth={2.2} /> : <span className="text-faint">—</span>}
        </span>
      ))}
    </>
  );
}
