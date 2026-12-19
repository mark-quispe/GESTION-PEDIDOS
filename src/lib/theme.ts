export type ThemePref = "light" | "dark";
export const THEME_KEY = "tema";

/**
 * Script en línea que corre antes del primer pintado: lee la preferencia guardada
 * y fija data-theme en <html>, así no hay destello del tema equivocado.
 * Solo una elección explícita de Noche activa el tema oscuro.
 */
export const themeScript = `(function(){
  var pref;
  try { pref = localStorage.getItem("${THEME_KEY}"); } catch {}
  document.documentElement.dataset.theme = pref === "dark" ? "dark" : "light";
})()`;
