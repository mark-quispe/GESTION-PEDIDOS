import type { NextAuthConfig } from "next-auth";

/**
 * Configuración sin base de datos: la usa el proxy (src/proxy.ts) para
 * mandar a /entrar a quien no inició sesión. La validación real de rol se hace
 * en el servidor (src/lib/auth-guard.ts) en cada página y Server Action.
 */
export const authConfig = {
  providers: [],
  pages: { signIn: "/entrar", error: "/entrar" },
  // RNF-13: la sesión vence a los 30 días.
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  trustHost: true,
  callbacks: {
    authorized({ auth, request }) {
      // Política de privacidad: pública, Google la pide para publicar la app OAuth.
      if (request.nextUrl.pathname === "/privacidad") return true;
      // Render público de la portada; no contiene datos del estudio.
      if (["/images/architecture-concept.png", "/images/architecture-model.png", "/images/architecture-model-day.png", "/images/casa-patio-light.png", "/images/casa-patio-dark.png"].includes(request.nextUrl.pathname)) return true;
      const isLoggedIn = !!auth?.user;
      const isEntry = request.nextUrl.pathname.startsWith("/entrar");
      // Con ?error= se queda en /entrar aunque haya sesión: si la cuenta perdió el acceso, mandarla al Inicio hace un bucle.
      if (isEntry) return isLoggedIn && !request.nextUrl.searchParams.has("error") ? Response.redirect(new URL("/", request.nextUrl)) : true;
      return isLoggedIn;
    },
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.demo = (user as { demo?: boolean }).demo ?? false;
      }
      return token;
    },
    session({ session, token }) {
      if (token.uid) session.user.id = token.uid as string;
      (session as { demo?: boolean }).demo = !!token.demo;
      return session;
    },
  },
} satisfies NextAuthConfig;
