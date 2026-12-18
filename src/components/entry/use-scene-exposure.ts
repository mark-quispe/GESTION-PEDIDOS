import { useLayoutEffect, type RefObject } from "react";

/** Locate the lamp on the rendered façade, including the responsive crop. */
export function useSceneExposure(stage: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const model = stage.current;
    const page = model?.closest<HTMLElement>(".entry-page");
    const lamp = model?.querySelector<HTMLElement>("[data-house-light-source]");
    if (!page || !lamp || !model) return;
    const zones = Array.from(page.querySelectorAll<HTMLElement>("[data-exposure-zone]"));

    const measure = () => {
      const bounds = page.getBoundingClientRect();
      const light = lamp.getBoundingClientRect();
      const lampX = light.left + light.width / 2;
      const lampY = light.top + light.height / 2;
      const x = lampX - bounds.left;
      const y = lampY - bounds.top;
      const range = Math.hypot(Math.max(x, bounds.width - x), Math.max(y, bounds.height - y));
      if (!range) return;
      const feather = Math.min(245, Math.max(110, bounds.width * .16));
      const distances = zones.map((zone) => {
        const box = zone.getBoundingClientRect();
        return Math.hypot(box.left + box.width / 2 - lampX, box.top + box.height / 2 - lampY) / range;
      });

      page.style.setProperty("--entry-source-x", x + "px");
      page.style.setProperty("--entry-source-y", y + "px");
      page.style.setProperty("--entry-wave-range", range + "px");
      page.style.setProperty("--entry-wave-feather", feather + "px");
      page.style.setProperty("--entry-feather-fraction", String(feather / range));
      zones.forEach((zone, i) => zone.style.setProperty("--entry-distance", String(distances[i])));
    };

    measure();
    const layout = new ResizeObserver(measure);
    layout.observe(page);
    layout.observe(model);
    // Sample again at the start of each transition to include any pointer tilt.
    const theme = new MutationObserver(measure);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      layout.disconnect();
      theme.disconnect();
    };
  }, [stage]);
}
