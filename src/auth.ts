import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { batch, db, dbReady } from "@/db";
import { users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { authConfig } from "./auth.config";

/** Acceso de prueba: solo en desarrollo o si se enciende a propósito fuera de Vercel.
 * En Vercel (VERCEL=1) nunca se activa, aunque alguien ponga ENABLE_DEV_LOGIN. */
export const devLoginEnabled = !process.env.VERCEL && (process.env.NODE_ENV === "development" || process.env.ENABLE_DEV_LOGIN === "1");
/** RF-53 y RNF-20: la demo tiene su interruptor y viene apagada; solo se enciende en su propio despliegue. */
export const demoEnabled = process.env.DEMO_ENABLED === "1";
export const googleEnabled = !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export const SIN_ACCESO_COOKIE = "sin_acceso";

async function findActive(email: string) {
  await dbReady();
  const u = await db.query.users.findFirst({ where: eq(users.email, email.toLowerCase()) });
  return u?.active ? u : null;
}

/** RNF-24: cada inicio de sesión queda en el Historial, junto con la fecha del último ingreso. */
async function logLogin(userId: string, how: string) {
  await batch([
    db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId)),
    audit({ entity: "sesion", entityId: userId, action: "entrar", summary: how, userId }),
  ]);
}

/** RNF-24: también los intentos con un correo que no tiene acceso. */
async function logRejected(email: string) {
  await audit({ entity: "sesion", entityId: email || "desconocido", action: "rechazado", summary: `intento de entrar sin acceso: ${email || "correo desconocido"}`, userId: null });
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    // RF-01: solo nombre y correo. El permiso de Drive es aparte (RF-22).
    ...(googleEnabled ? [Google] : []),
    // Los accesos de prueba y de demo solo existen donde están encendidos: en producción ni se registran.
    ...(devLoginEnabled ? [Credentials({
      id: "dev",
      name: "Acceso de prueba",
      credentials: { email: {} },
      async authorize(c) {
        if (!devLoginEnabled || typeof c?.email !== "string") return null;
        const u = await findActive(c.email);
        if (!u) return null;
        await logLogin(u.id, "acceso de prueba");
        return { id: u.id, name: u.name, email: u.email };
      },
    })] : []),
    ...(demoEnabled ? [Credentials({
      id: "demo",
      name: "Demo",
      credentials: {},
      async authorize() {
        if (!demoEnabled) return null;
        // La demo entra como administrador del estudio ficticio (RF-53).
        const u = await findActive("mark@estudio.test");
        if (!u) return null;
        await audit({ entity: "sesion", entityId: u.id, action: "entrar", summary: "demo", userId: u.id });
        return { id: u.id, name: u.name, email: u.email, demo: true };
      },
    })] : []),
  ],
  callbacks: {
    ...authConfig.callbacks,
    /** RF-02: solo entran los correos que el admin autorizó. */
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      const email = user.email?.toLowerCase();
      // Solo correos que Google ya verificó.
      const verified = profile?.email_verified === true;
      const u = email && verified ? await findActive(email) : null;
      if (!u) {
        await logRejected(email ?? "");
        (await cookies()).set(SIN_ACCESO_COOKIE, email ?? "", { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/" });
        return "/entrar?error=sin-acceso";
      }
      user.id = u.id;
      if (!u.image && user.image) await db.update(users).set({ image: user.image }).where(eq(users.id, u.id));
      await logLogin(u.id, "Google");
      return true;
    },
    async jwt({ token, user, account }) {
      if (user && account?.provider === "google") {
        // El id de Google no es el nuestro: se busca por correo.
        const u = user.email ? await findActive(user.email) : null;
        token.uid = u?.id;
        token.demo = false;
        return token;
      }
      return authConfig.callbacks.jwt({ token, user });
    },
  },
});
