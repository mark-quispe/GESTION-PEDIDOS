export type ThemePref = "light" | "dark" | "system";
export const THEME_KEY = "tema";

/**
 * Script en línea que corre antes del primer pintado: lee la preferencia guardada
 * y fija data-theme en <html>, así no hay destello del tema equivocado.
 * La portada inicia de día y el panel conserva su preferencia predeterminada.
 */
export const themeScript = `(function(){
  var landing = location.pathname === "/entrar" || location.pathname === "/entrar/";
  var pref;
  try { pref = localStorage.getItem("${THEME_KEY}"); } catch {}
  var dark = landing ? pref === "dark" :
    pref === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : pref !== "light";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})()`;
