import type { Metadata } from "next";
import Link from "next/link";
import { STUDIO_NAME } from "@/lib/studio";
import "./privacidad.css";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description: "Qué datos usa la app de gestión de pedidos del estudio y para qué.",
  robots: { index: true, follow: false },
};

const WHATSAPP = "946 779 608";
const INSTAGRAM = "trampil";
const ACTUALIZADA = "17 de diciembre de 2026";

/**
 * Página pública (sin sesión). Google la pide para publicar la app OAuth.
 * Si cambian los permisos de Google o dónde se guardan los datos, actualizarla.
 */
export default function PrivacyPage() {
  return (
    <main className="privacy">
      <article>
        <p className="privacy-kicker">{STUDIO_NAME} · Gestión de pedidos</p>
        <h1>Política de privacidad</h1>
        <p className="privacy-meta">Última actualización: {ACTUALIZADA}</p>

        <p>
          Esta app es una herramienta <strong>interna</strong> del estudio {STUDIO_NAME} (Lima, Perú) para registrar y
          gestionar pedidos. No es una tienda ni está abierta al público: solo entra el personal al que el administrador dio
          acceso. Los clientes no entran a la app.
        </p>

        <h2>Qué datos de Google usamos</h2>
        <ul>
          <li>
            <strong>Al iniciar sesión</strong> (Google): tu nombre, tu correo y tu foto de perfil. Sirven solo para
            identificarte, comprobar que el administrador te dio acceso y mostrar quién hizo cada cambio.
          </li>
          <li>
            <strong>Google Drive</strong> (solo la cuenta del administrador, permiso <code>drive.file</code>): la app
            solo ve los archivos y carpetas que ella misma crea o que el administrador elige con el selector de Google. Todo
            se guarda dentro de la carpeta del estudio en ese Drive (trabajos, entregas, comprobantes de pago y el respaldo
            diario). No ve el resto del Drive.
          </li>
        </ul>

        <h2>Qué otros datos guarda la app</h2>
        <p>
          Los que el equipo registra para atender los pedidos: datos de contacto de los clientes (nombre, WhatsApp,
          universidad, carrera y ciclo), los trabajos, sus precios, pagos y comprobantes, y un historial de cambios con
          quién y cuándo los hizo. Una vez al día se guarda un respaldo en el Drive del estudio.
        </p>

        <h2>Para qué y con quién</h2>
        <ul>
          <li>Solo para la gestión interna de los pedidos del estudio.</li>
          <li>No vendemos ni compartimos datos, salvo con los proveedores que alojan el servicio.</li>
          <li>
            Los datos se alojan en servicios que la app necesita para funcionar: Vercel (la app), Neon (la base de datos)
            y Google Drive (los archivos).
          </li>
          <li>
            El uso que hace {STUDIO_NAME} de la información recibida de las API de Google cumple la{" "}
            <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
              Política de Datos del Usuario de los Servicios de las API de Google
            </a>
            , incluidos los requisitos de Uso Limitado.
          </li>
        </ul>

        <h2>Seguridad y conservación</h2>
        <p>
          La conexión va cifrada (HTTPS) y el permiso de Drive se guarda cifrado. Nada se borra de golpe: los registros
          eliminados se conservan marcados como borrados para poder recuperarlos y mantener el historial. Cuando el
          administrador quita el acceso a una persona, deja de poder entrar y de ver la carpeta compartida.
        </p>

        <h2>Tus derechos</h2>
        <p>
          Puedes pedir acceso a tus datos, corregirlos o eliminarlos, según la Ley N.° 29733 de Protección de Datos
          Personales del Perú. Escríbenos por WhatsApp al{" "}
          <a href={`https://wa.me/51${WHATSAPP.replace(/\s/g, "")}`} target="_blank" rel="noreferrer">
            {WHATSAPP}
          </a>{" "}
          o por Instagram a{" "}
          <a href={`https://www.instagram.com/${INSTAGRAM}/`} target="_blank" rel="noreferrer">
            @{INSTAGRAM}
          </a>
          . También puedes quitar en cualquier momento el permiso
          que diste a la app desde{" "}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">
            tu cuenta de Google
          </a>
          .
        </p>

        <p className="privacy-back">
          <Link href="/entrar">Volver a la app</Link>
        </p>
      </article>
    </main>
  );
}
