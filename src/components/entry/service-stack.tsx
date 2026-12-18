"use client";

import { useEffect, useRef, useState } from "react";
import Image, { type StaticImageData } from "next/image";
import { ArrowRight, Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";
import md from "./service-images/md.png";
import planos from "./service-images/pl.png";
import maquetas from "./service-images/mq.png";
import pc from "./service-images/pc.png";
import la from "./service-images/la.png";
import lg from "./service-images/lg.png";
import de from "./service-images/de.png";
import pa from "./service-images/pa.png";
import to from "./service-images/to.png";
import bim from "./service-images/bim.png";
import ur from "./service-images/ur.png";
import gen from "./service-images/gen.png";
import exv from "./service-images/exv.png";
import doc from "./service-images/doc.png";
import imp from "./service-images/imp.png";
import ot from "./service-images/ot.png";
import "./service-stack.css";

type Category = { code: string; name: string; items: string[] };

const previews: Record<string, { image: StaticImageData; alt: string }> = {
  MD: { image: md, alt: "Comparación del modelo 3D y el render de una fachada de dos pisos." },
  PL: { image: planos, alt: "Plano de vivienda con mobiliario y cotas." },
  MQ: { image: maquetas, alt: "Maqueta de un pabellón sobre un terreno escalonado de cartón." },
  PC: { image: pc, alt: "Planta con zonas de uso y recorridos." },
  LA: { image: la, alt: "Lámina de presentación de un centro cultural." },
  LG: { image: lg, alt: "Isométrico desarmado de una vivienda." },
  DE: { image: de, alt: "Corte y detalle constructivo de una escalera." },
  PA: { image: pa, alt: "Paneles de presentación de un parque biblioteca." },
  TO: { image: to, alt: "Plano topográfico con curvas de nivel." },
  BIM: { image: bim, alt: "Modelo de coordinación de estructura e instalaciones." },
  UR: { image: ur, alt: "Mapa de usos de suelo con leyenda." },
  GEN: { image: gen, alt: "Infografía sobre consumo de agua." },
  EXV: { image: exv, alt: "Ejercicio de función cuadrática con su gráfica." },
  DOC: { image: doc, alt: "Memoria descriptiva de una vivienda." },
  IMP: { image: imp, alt: "Ploteo de un plano a color." },
  OT: { image: ot, alt: "Diseño a medida de mobiliario de cocina." },
};

export function ServiceStack({ categories }: { categories: Category[] }) {
  const viewer = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const stride = useRef(0);
  const [selection, setSelection] = useState("MD");
  const selected = Math.max(0, categories.findIndex(({ code }) => code === selection));
  const current = categories[selected];
  const [slide, setSlide] = useState<{ from: number; direction: number } | null>(null);
  function step(direction: number) {
    if (categories.length < 2) return;
    setZoomed(false);
    viewer.current?.querySelector(".service-sheet")?.scrollTo(0, 0);
    setSlide(matchMedia("(prefers-reduced-motion: reduce)").matches ? null : { from: selected, direction });
    choose((selected + direction + categories.length) % categories.length);
  }
  const stack = Array.from({ length: Math.min(3, categories.length) },
    (_, depth) => categories[(selected + depth) % categories.length]);

  useEffect(() => {
    const rail = track.current!;
    const panel = rail.firstElementChild as HTMLElement;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const mouse = matchMedia("(any-hover: hover) and (any-pointer: fine)");
    // En celular no se guía con el scroll: se elige tocando (Mark, 18/12).
    const phone = matchMedia("(max-width: 768px)");
    let delta = 0;
    let last = 0;
    const wheel = (event: WheelEvent) => {
      if (!mouse.matches || event.ctrlKey || event.shiftKey || viewer.current?.open ||
          !event.cancelable || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const target = event.target;
      if (!(target instanceof Element) || !target.closest(".service-stack-picker, .service-stack-card") ||
          target.closest("details[open] ul")) return;

      const direction = Math.sign(event.deltaY);
      const code = list.current?.querySelector<HTMLInputElement>(":checked")?.value;
      const i = categories.findIndex(c => c.code === code);
      const next = categories[i + direction];
      // Let the page continue naturally at either end of the catalogue.
      if (!next || i < 0) return;
      event.preventDefault();
      if (event.timeStamp - last > 160 || Math.sign(delta) !== direction) delta = 0;
      last = event.timeStamp;
      delta += event.deltaY * (event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? innerHeight : 1);
      if (Math.abs(delta) >= 55) {
        setSelection(next.code);
        delta = 0;
      }
    };
    const update = () => {
      if (!stride.current || viewer.current?.open) return;
      const distance = panel.getBoundingClientRect().top - rail.getBoundingClientRect().top;
      const i = Math.round(distance / stride.current);
      setSelection(categories[Math.min(categories.length - 1, Math.max(0, i))].code);
    };
    const measure = () => {
      const height = panel.offsetHeight;
      const header = rail.closest(".entry-page")?.querySelector("header")?.offsetHeight ?? 0;
      const enabled = !mouse.matches && !phone.matches && !reduced.matches && categories.length > 1 && height < innerHeight - header - 20;
      stride.current = enabled ? Math.round(Math.min(220, innerHeight * .22)) : 0;
      rail.toggleAttribute("data-guided", enabled);
      rail.style.setProperty("--travel", Math.max(0, categories.length - 1) * stride.current + "px");
      rail.style.setProperty("--pin", Math.round((innerHeight + header - height) / 2) + "px");
      update();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    rail.addEventListener("wheel", wheel, { passive: false });
    mouse.addEventListener("change", measure);
    phone.addEventListener("change", measure);
    reduced.addEventListener("change", measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", update, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      rail.removeEventListener("wheel", wheel);
      mouse.removeEventListener("change", measure);
      phone.removeEventListener("change", measure);
      reduced.removeEventListener("change", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", update);
    };
  }, [categories]);

  useEffect(() => {
    const scroller = list.current!;
    const row = scroller.children[selected];
    if (!row) return;
    const box = row.getBoundingClientRect();
    scroller.scrollTop += box.top - scroller.getBoundingClientRect().top + (box.height - scroller.clientHeight) / 2;
  }, [selected]);

  function choose(i: number) {
    setSelection(categories[i].code);
    if (!stride.current) return;
    const rail = track.current!;
    const pin = parseFloat(rail.style.getPropertyValue("--pin"));
    window.scrollBy({ top: rail.getBoundingClientRect().top - pin + i * stride.current, behavior: "instant" });
  }

  return (
    <section id="servicios" className="entry-wrap service-stack" aria-labelledby="services-title">
      <div ref={track} className="service-track">
      <div className="service-stack-layout" data-exposure-zone="">
        <fieldset className="service-stack-picker">
          <legend className="sr-only">Seleccionar servicio</legend>
          <div className="service-heading">
            <h2 id="services-title">Servicios</h2>
            {current && <span>{selected + 1} / {categories.length}</span>}
          </div>
          <div className="service-stack-list" ref={list}>
            {categories.map(({ code, name }, i) => (
              <label className="service-stack-option" key={code}>
                <input className="sr-only" type="radio" name="servicio-destacado" value={code}
                  aria-controls="service-preview" checked={current.code === code}
                  onChange={() => choose(i)} />
                <span className="service-stack-code" aria-hidden="true">{code}</span>
                <span>{name}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </label>
            ))}
          </div>
          <a className="service-skip" href="#pedidos">Ir a contacto ↓</a>
          {!current && <p>No hay servicios disponibles en este momento.</p>}
        </fieldset>
        {stack.map(({ code }, depth) => {
          const { image, alt } = previews[code] ?? previews.OT;
          return (
            <div className="service-stack-card" key={code} data-depth={depth}
              aria-hidden={depth !== 0} id={depth === 0 ? "service-preview" : undefined}>
              <div className="service-stack-image">
                <Image src={image} alt={alt} fill sizes="(max-width: 760px) 90vw, (max-width: 1600px) 52vw, 890px" />
                {depth === 0 && (
                  <button type="button" className="service-expand" aria-label={`Ampliar ejemplo de ${current.name}`}
                    onClick={() => viewer.current?.showModal()}>
                    <Maximize2 size={18} />
                  </button>
                )}
                {/* Mark, 18/12: triángulos como en Autores, otra forma de pasar de un servicio a otro (da la vuelta). */}
                {depth === 0 && categories.length > 1 && <>
                  <button type="button" className="service-step service-card-step service-card-prev" aria-label="Servicio anterior"
                    aria-controls="service-preview" onClick={() => choose((selected - 1 + categories.length) % categories.length)} />
                  <button type="button" className="service-step service-card-step service-card-next" aria-label="Servicio siguiente"
                    aria-controls="service-preview" onClick={() => choose((selected + 1) % categories.length)} />
                </>}
              </div>
              {depth === 0 && (
                <div className="service-stack-details" key={current.code}>
                  <h3 aria-live="polite">{current.name}</h3>
                  <small>Ejemplo ilustrativo</small>
                  <details>
                    <summary>{current.items.length === 1 ? "Ver servicio" : `Ver ${current.items.length} servicios`}</summary>
                    <ul>{current.items.map((item, i) => <li key={i}>{item}</li>)}</ul>
                  </details>
                </div>
              )}
            </div>
          );
        })}
      </div>
      </div>
      {current && (
        <dialog ref={viewer} className="service-viewer" aria-labelledby="service-viewer-title"
          onClose={() => { setZoomed(false); setSlide(null); }}
          onKeyDown={event => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              step(event.key === "ArrowLeft" ? -1 : 1);
            }
          }}
          onClick={event => { if (event.target === event.currentTarget) viewer.current?.close(); }}>
          <article>
            <header>
              <div>
                <h3 id="service-viewer-title" aria-live="polite">{current.name}</h3>
                <small>Ejemplo ilustrativo · {selected + 1} / {categories.length}</small>
              </div>
              <button type="button" aria-label={zoomed ? "Ajustar imagen" : "Acercar imagen"}
                onClick={() => { setSlide(null); setZoomed(!zoomed); }}>
                {zoomed ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
              </button>
              <button type="button" aria-label="Cerrar imagen" onClick={() => viewer.current?.close()}><X size={19} /></button>
            </header>
            <div className="service-gallery">
              <div className="service-sheet" data-zoomed={zoomed} tabIndex={zoomed ? 0 : -1}
                data-direction={slide?.direction}>
                {(slide ? [slide.from, selected] : [selected]).map(i => {
                  const code = categories[i].code;
                  const { image, alt } = previews[code] ?? previews.OT;
                  return <Image key={code} src={image} alt={i === selected ? alt : ""}
                    data-leaving={i !== selected} unoptimized
                    onAnimationEnd={() => { if (i === selected) setSlide(null); }} />;
                })}
              </div>
              {categories.length > 1 && <>
                <button type="button" className="service-step service-prev" aria-label="Servicio anterior" onClick={() => step(-1)} />
                <button type="button" className="service-step service-next" aria-label="Servicio siguiente" onClick={() => step(1)} />
              </>}
            </div>
          </article>
        </dialog>
      )}
    </section>
  );
}
