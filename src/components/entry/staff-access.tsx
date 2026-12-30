import { ArrowRight, ChevronDown, CircleAlert, LockKeyhole } from "lucide-react";
import { demoEnabled, googleEnabled } from "@/auth";
import { enterDemo, enterDev, enterWithGoogle } from "@/actions/session";
import { rolesLabel } from "@/lib/domain";
import { GoogleLogo } from "./socials";

type StaffAccessProps = {
  devUsers: { email: string; name: string; roles: string[] }[];
  error: string | null;
  noAccessEmail: string | null;
};

export function StaffAccess({ devUsers, error, noAccessEmail }: StaffAccessProps) {
  const devForm = devUsers.length > 0 && (
    <form action={enterDev} className="entry-profile-form">
      <label htmlFor="entry-profile">Perfil de prueba</label>
      <div className="entry-profile-row">
        <div className="entry-profile-select">
          <select id="entry-profile" name="email" defaultValue="" required>
            <option value="" disabled>Selecciona una cuenta</option>
            {devUsers.map((user) => (
              <option key={user.email} value={user.email}>{user.name} · {rolesLabel(user.roles)}</option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </div>
        <button type="submit" className={googleEnabled ? "entry-button entry-button-secondary" : "entry-button fog-button"}>
          Ingresar<ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </form>
  );

  return (
    <div id="acceso" className="entry-access" tabIndex={-1}>
      {error && (
        <div role="alert" className="entry-error notice-shake" data-state="open">
          <CircleAlert size={18} aria-hidden="true" />
          {noAccessEmail ? (
            <p><strong>{noAccessEmail}</strong> no tiene acceso. Pídele al administrador que te agregue al equipo o entra con otra cuenta.</p>
          ) : <p>{error === "demo" ? "La demo no está disponible ahora." : error === "sesion" ? "Tu sesión ya no tiene acceso. Vuelve a entrar o pídele acceso al administrador." : "No se pudo entrar. Inténtalo de nuevo."}</p>}
        </div>
      )}
      <form action={enterWithGoogle}>
        <button type="submit" className="entry-button entry-google" disabled={!googleEnabled} aria-describedby="google-access-note">
          <GoogleLogo />{noAccessEmail ? "Usar otra cuenta" : "Entrar con Google"}<ArrowRight size={16} aria-hidden="true" />
        </button>
        <p id="google-access-note" className="entry-access-note">
          <LockKeyhole size={13} aria-hidden="true" />
          {googleEnabled ? "Acceso para los correos autorizados por el administrador." : "El acceso con Google está pendiente de configuración."}
        </p>
      </form>
      {devForm}
      {demoEnabled && (
        <form action={enterDemo} className="entry-demo-form">
          <button type="submit" className="entry-text-link">Explorar la demo<ArrowRight size={15} aria-hidden="true" /></button>
          <p>Usa datos de ejemplo y no guarda cambios.</p>
        </form>
      )}
    </div>
  );
}
