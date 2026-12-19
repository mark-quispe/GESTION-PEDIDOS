import type { Metadata } from "next";
import Image from "next/image";
import { cookies, headers } from "next/headers";
import { enterDev } from "@/actions/session";
import { VIEW_COOKIE } from "@/lib/auth-guard";
import { connection } from "next/server";
import { ArrowDown, ArrowUpRight, Box, ClipboardPlus, FileSearch, MessageCircle, PencilRuler, Ruler } from "lucide-react";
import { asc, eq } from "drizzle-orm";
import { db, isLocalDb } from "@/db";
import { users } from "@/db/schema";
import { devLoginEnabled, SIN_ACCESO_COOKIE } from "@/auth";
import { StaffAccess } from "@/components/entry/staff-access";
import { AuthorProfile } from "@/components/entry/author-profile";
import { ServiceStack } from "@/components/entry/service-stack";
import { StudioViewer } from "@/components/entry/studio-viewer";
import { BrandMark } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { InteractiveHouse } from "@/components/entry/interactive-house";
import { SOCIAL_LABEL, SocialIcon, socialHref, type SocialKey } from "@/components/entry/socials";
import { getTarifario } from "@/lib/queries/catalog";
import { getSettings } from "@/lib/settings";
import "@/components/entry/entry-skin.css";

async function localAdminAvailable() {
  if (process.env.NODE_ENV !== "development" || !isLocalDb) return false;
  const host = (await headers()).get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)) return false;
  const account = await db.query.users.findFirst({
    where: eq(users.email, "mark@estudio.test"),
    columns: { active: true, roles: true },
  });
  return account?.active && account.roles.includes("admin");
}

async function enterLocalAdmin() {
  "use server";
  if (!(await localAdminAvailable())) throw new Error("Acceso local no disponible");
  (await cookies()).delete(VIEW_COOKIE);
  const data = new FormData();
  data.set("email", "mark@estudio.test");
  await enterDev(data);
}

export const metadata: Metadata = {
  title: "Acceso al estudio",
  description: "Acceso del personal al sistema de pedidos del estudio de arquitectura.",
};

/** RF-52: página de entrada. RF-02: pantalla «sin acceso». */
export default async function EntryPage({ searchParams }: PageProps<"/entrar">) {
  await connection();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const noAccessEmail = error === "sin-acceso" ? (await cookies()).get(SIN_ACCESO_COOKIE)?.value || "Tu correo" : null;
  const s = await getSettings();
  const catalog = new Map<string, { code: string; name: string; items: string[] }>();
  for (const { categoryCode: code, categoryName: name, name: item } of await getTarifario()) {
    if (!catalog.has(code)) catalog.set(code, { code, name, items: [] });
    catalog.get(code)!.items.push(item);
  }
  const featured = ["MD", "PL", "MQ"];
  const categories = [
    ...featured.flatMap(code => catalog.get(code) ?? []),
    ...Array.from(catalog.values()).filter(({ code }) => !featured.includes(code)),
  ];
  const socials = (["instagram", "tiktok", "facebook", "whatsapp"] as SocialKey[]).filter((key) => s[key]);
  const devUsers = devLoginEnabled && sp.dev === "1"
    ? await db.select({ name: users.name, email: users.email, roles: users.roles })
        .from(users).where(eq(users.active, true)).orderBy(asc(users.createdAt))
    : [];
  const contact = (message: string) => {
    if (s.whatsapp) {
      const url = new URL(socialHref("whatsapp", s.whatsapp));
      url.searchParams.set("text", message);
      return url.toString();
    }
    if (s.contactEmail) return `mailto:${s.contactEmail}?body=${encodeURIComponent(message)}`;
    return null;
  };
  const requests = [
    { title: "Registrar pedido", detail: "Comparte los requisitos y la fecha de tu entrega.", icon: ClipboardPlus, href: contact("Hola, quiero registrar un pedido de arquitectura. ¿Qué datos necesitan?") },
    { title: "Ver estado de mi pedido", detail: "Consulta el avance con tu código de pedido y el nombre del titular.", icon: FileSearch, href: contact("Hola, quiero consultar el estado de mi pedido. Mi código es: ") },
    { title: "Cotizar pedido", detail: "Consulta el alcance, el plazo y el precio de tu proyecto.", icon: Ruler, href: contact("Hola, quisiera cotizar un pedido de arquitectura. Necesito: ") },
    { title: "Consultar servicios", detail: "Conversa con el estudio sobre el tipo de entrega que necesitas.", icon: MessageCircle, href: contact("Hola, quisiera información sobre sus servicios de arquitectura.") },
  ];

  return (
    <div className="entry-page" id="inicio">
      <a className="entry-skip" href="#contenido">Saltar al contenido</a>
      <header className="entry-header entry-wrap" data-exposure-zone="">
        <a href="#inicio" className="entry-brand" aria-label={`${s.studioName}, inicio`}>
          {s.logoUrl ? <Image unoptimized src={s.logoUrl} alt="" width={42} height={42} /> : <BrandMark size={42} />}
          <span><strong>{s.studioName}</strong><small>Arquitectura y diseño</small></span>
        </a>
        <nav className="entry-navigation" aria-label="Navegación principal">
          <a href="#inicio">Inicio</a>
          <a href="#servicios">Servicios</a>
          <AuthorProfile />
          <a href="#pedidos">Contacto</a>
          <div className="entry-lighting">
            <ThemeToggle transitionStyle="architecture" />
            {await localAdminAvailable() && (
              <form action={enterLocalAdmin}>
                <button className="entry-dev-admin" type="submit" title="Entrar como admin de prueba">Admin</button>
              </form>
            )}
          </div>
        </nav>
      </header>

      <main className="entry-main" id="contenido">
        <section className="entry-hero" aria-labelledby="entry-title">
          <div className="entry-hero-main entry-wrap">
            <div className="entry-copy" data-exposure-zone="">
              <p className="entry-studio">Estudio de arquitectura</p>
              <h1 id="entry-title">Arquitectura, <span>del plano al espacio.</span></h1>
              <p className="entry-lead">Diseño, planos y representación arquitectónica. Un espacio para desarrollar cada idea, desde sus primeros trazos hasta sus detalles.</p>
              <StaffAccess devUsers={devUsers} error={error} noAccessEmail={noAccessEmail} />
              <ul className="entry-specialties">
                <li><PencilRuler aria-hidden="true" />Diseño arquitectónico</li>
                <li><Ruler aria-hidden="true" />Planos y detalles</li>
                <li><Box aria-hidden="true" />Modelado 3D</li>
              </ul>
            </div>
            <div className="entry-showcase">
              <div className="entry-stage-floor" aria-hidden="true" />
              <InteractiveHouse />
            </div>
          </div>
          <div className="entry-hero-foot entry-wrap" data-exposure-zone="">
            <a className="entry-explore" data-exposure-zone="" href="#servicios"><span><ArrowDown size={15} /></span>Explorar los servicios</a>
          </div>
        </section>

        <StudioViewer />
        <ServiceStack categories={categories} />

        <section className="entry-contact" data-exposure-zone="" id="pedidos" aria-labelledby="requests-title">
          <div className="entry-wrap">
            <h2 id="requests-title">Contacto y pedidos</h2>
            <div className="entry-request-grid">
              {requests.map(({ title, detail, icon: Icon, href }) => (
                <article className="entry-request-card" key={title}>
                  <Icon size={23} strokeWidth={1.35} aria-hidden="true" /><h3>{title}</h3><p>{detail}</p>
                  {href && <a className="entry-text-link" href={href} target={s.whatsapp ? "_blank" : undefined} rel={s.whatsapp ? "noreferrer" : undefined} aria-label={`${title} por ${s.whatsapp ? "WhatsApp" : "correo"}`}>{s.whatsapp ? "Abrir WhatsApp" : "Escribir al estudio"}<ArrowUpRight size={15} /></a>}
                </article>
              ))}
            </div>
            {!s.whatsapp && !s.contactEmail && <p className="entry-contact-note">El estudio aún no ha publicado su contacto para pedidos.</p>}
          </div>
        </section>

      </main>

      <footer className="entry-footer entry-wrap" data-exposure-zone="">
        <p>{s.studioName} <span> / </span> Arquitectura y diseño</p>
        {socials.length > 0 && <nav className="entry-socials" aria-label="Redes del estudio">{socials.map((key) => <a key={key} href={socialHref(key, s[key]!)} target="_blank" rel="noreferrer" aria-label={SOCIAL_LABEL[key]}><SocialIcon name={key} /><span>{SOCIAL_LABEL[key]}</span></a>)}</nav>}
      </footer>
    </div>
  );
}
