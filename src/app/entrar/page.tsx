import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { ArrowRight, Box, CircleAlert, LockKeyhole, PencilRuler, Ruler } from "lucide-react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { demoEnabled, devLoginEnabled, googleEnabled, SIN_ACCESO_COOKIE } from "@/auth";
import { enterDemo, enterDev, enterWithGoogle } from "@/actions/session";
import { BrandTile } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { EntryPlan } from "@/components/entry/entry-plan";
import "@/components/entry/entry-skin.css";
import { GoogleLogo, SOCIAL_LABEL, SocialIcon, socialHref, type SocialKey } from "@/components/entry/socials";
import { getSettings } from "@/lib/settings";
import { rolesLabel } from "@/lib/domain";

export const metadata: Metadata = { title: "Estudio de arquitectura", description: "Arquitectura, planos y representación de espacios. Acceso al equipo del estudio." };

/** RF-52: página de entrada. RF-02: pantalla «sin acceso». */
export default async function EntryPage({ searchParams }: PageProps<"/entrar">) {
  await connection();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const noAccessEmail = error === "sin-acceso" ? (await cookies()).get(SIN_ACCESO_COOKIE)?.value || "Tu correo" : null;
  const s = await getSettings();
  const socials = (["instagram", "tiktok", "facebook", "whatsapp"] as SocialKey[]).filter((k) => s[k]);
  const devUsers = devLoginEnabled ? await db.select().from(users).where(eq(users.active, true)).orderBy(asc(users.createdAt)) : [];

  return (
    <div className="entry-page">
      <a className="entry-skip" href="#acceso">Saltar al acceso</a>
      <header className="entry-header">
        <BrandTile name={s.studioName} sub="Arquitectura y diseño" size={40} />
        <div className="entry-header-right"><span className="entry-private-label"><LockKeyhole size={14} />Espacio del equipo</span><ThemeToggle /></div>
      </header>
      <main className="entry-main" id="contenido">
        <section className="entry-hero hero" data-enter aria-labelledby="entry-title">
          <div className="entry-copy">
            <p className="entry-eyebrow"><span />Estudio de arquitectura</p>
            <h1 id="entry-title">Arquitectura,<br /> <span>del plano al espacio.</span></h1>
            <p className="entry-lead">Diseño, planos y representación arquitectónica. Un espacio para desarrollar cada idea, desde sus primeros trazos hasta sus detalles.</p>
            <div className="entry-access" id="acceso">
              {noAccessEmail && <div role="alert" className="entry-error"><CircleAlert size={18} /><p><strong>{noAccessEmail}</strong> no tiene acceso. Pídele al administrador que te agregue al equipo o entra con otra cuenta.</p></div>}
              {error === "demo" && <p role="alert" className="entry-error">La demo no está disponible ahora.</p>}
              {error && error !== "sin-acceso" && error !== "demo" && <p role="alert" className="entry-error">No se pudo entrar. Inténtalo de nuevo.</p>}
              <div className="entry-actions">
                {googleEnabled ? <form action={enterWithGoogle}><button type="submit" className="entry-button entry-button-primary"><GoogleLogo />{noAccessEmail ? "Usar otra cuenta" : "Entrar con Google"}<ArrowRight size={17} /></button></form> : <span className="entry-google-unavailable" title="Falta AUTH_GOOGLE_ID y AUTH_GOOGLE_SECRET"><GoogleLogo />Google sin configurar</span>}
                {demoEnabled && <form action={enterDemo}><button type="submit" className={`entry-button ${googleEnabled ? "entry-button-secondary" : "entry-button-primary"}`}>Ver la demo<ArrowRight size={17} /></button></form>}
              </div>
              <p className="entry-access-note"><LockKeyhole size={13} />Acceso para los correos autorizados por el administrador.</p>
              {demoEnabled && <p className="entry-demo-note">La demo usa datos de ejemplo y no guarda cambios.</p>}
            </div>
            <ul className="entry-capabilities" aria-label="Arquitectura y representación"><li><PencilRuler size={17} /><span>Diseño arquitectónico</span></li><li><Ruler size={17} /><span>Planos y detalles</span></li><li><Box size={17} /><span>Modelado 3D</span></li></ul>
          </div>
          <div className="entry-visual"><div className="entry-drawing"><div className="entry-drawing-header"><span>ARQUITECTURA</span><span>PLANTA · ESTUDIO</span></div><EntryPlan className="entry-architecture-plan" /><div className="entry-drawing-footer"><span>ESPACIO / FORMA / DETALLE</span><span aria-hidden="true">A—01</span></div></div></div>
        </section>
      </main>
      <footer className="entry-footer">
        <p>Arquitectura y diseño de espacios.</p>
        {socials.length > 0 && <nav className="entry-socials" aria-label="Redes del estudio">{socials.map((key) => <a key={key} href={socialHref(key, s[key]!)} target="_blank" rel="noreferrer" aria-label={SOCIAL_LABEL[key]}><SocialIcon name={key} /><span>{SOCIAL_LABEL[key]}</span></a>)}</nav>}
      </footer>
      {devUsers.length > 0 && <details className="entry-dev-access"><summary>Acceso de prueba · solo en desarrollo</summary><form action={enterDev}><div>{devUsers.map((user) => <button key={user.id} name="email" value={user.email} type="submit">{user.name}<span>{rolesLabel(user.roles)}</span></button>)}</div></form></details>}
    </div>
  );
}
