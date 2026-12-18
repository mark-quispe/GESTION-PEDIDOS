"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Box, DraftingCompass, Layers, X } from "lucide-react";
import portrait from "./author-portrait.png";
import valeria from "./author-valeria.png";
import "./author-profile.css";

const authors = [
  {
    name: "Mateo Rivas",
    photo: portrait,
    intro: "Diseño viviendas y espacios de encuentro en Lima. Mi primer taller fue la mesa del comedor, donde hacía maquetas de las casas de mi barrio con cartón de cajas de zapatos.",
    story: "Todavía empiezo cada proyecto con una maqueta. La giro junto a la ventana para ver cómo entra la luz. Después paso al plano y al modelo digital para estudiar los recorridos y afinar los detalles.",
    experience: [
      { icon: DraftingCompass, studio: "Taller Patio", role: "Dirección de diseño", years: "2022 – hoy" },
      { icon: Layers, studio: "Línea Sur", role: "Visualización 3D", years: "2019 – 2022" },
      { icon: Box, studio: "Casa de Cartón", role: "Maquetismo", years: "2016 – 2019" },
    ],
  },
  {
    name: "Valeria Prado",
    photo: valeria,
    intro: "Diseño interiores y muebles a medida en Lima. Aprendí a dibujar en la carpintería de mi abuelo, copiando en un cuaderno las piezas que él marcaba sobre la madera.",
    story: "Cuando visito una casa, pregunto dónde dejan las llaves, dónde leen y cuántos se sientan a comer los domingos. Con esas respuestas dibujo los primeros muebles y pruebo sus medidas en el espacio.",
    experience: [
      { icon: DraftingCompass, studio: "Taller Patio", role: "Diseño interior", years: "2022 – hoy" },
      { icon: Layers, studio: "Estudio Umbral", role: "Arquitectura", years: "2018 – 2022" },
      { icon: Box, studio: "Veta", role: "Mobiliario", years: "2015 – 2018" },
    ],
  },
];

export function AuthorProfile() {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [{ index, previous, direction }, setSlide] = useState({ index: 0, previous: -1, direction: 1 });
  const changeAuthor = (step: number) => {
    if (dialog.current?.hasAttribute("data-closing")) return;
    setSlide(current => ({
      index: (current.index + step + authors.length) % authors.length,
      previous: current.index,
      direction: step,
    }));
    dialog.current?.querySelector("article")?.scrollTo(0, 0);
  };
  const [open, setOpen] = useState(false);

  const close = async () => {
    const panel = dialog.current;
    if (!panel?.open || panel.hasAttribute("data-closing")) return;
    panel.setAttribute("data-closing", "");
    // Wait for the actual transition, including a reversal during opening.
    await Promise.allSettled(panel.getAnimations().map(animation => animation.finished));
    panel.close();
    panel.removeAttribute("data-closing");
    setOpen(false);
    setSlide({ index: 0, previous: -1, direction: 1 });
    trigger.current?.focus({ preventScroll: true });
  };

  // La tarjeta se abre debajo de «Autores» y difumina lo de atrás (Mark, 18/12).
  const place = () => {
    const box = trigger.current?.getBoundingClientRect();
    const panel = dialog.current;
    if (!box || !panel) return;
    const width = Math.min(532, innerWidth - 24);
    const margin = innerWidth >= 672 ? 68 : 12;
    const left = Math.max(margin, Math.min(innerWidth - width - margin, box.left + box.width / 2 - width / 2));
    // En celular el menú va en dos filas: la tarjeta sale debajo de toda la barra superior.
    const bar = trigger.current!.closest("header")?.getBoundingClientRect().bottom ?? 0;
    const top = innerWidth <= 768 ? Math.max(box.bottom, bar) + 8 : box.bottom + 10;
    panel.style.setProperty("--author-top", Math.round(top) + "px");
    panel.style.setProperty("--author-left", Math.round(left) + "px");
    panel.style.setProperty("--author-origin", Math.round(box.left + box.width / 2 - left) + "px");
    panel.style.setProperty("--author-shift", Math.round(box.top + box.height / 2 - top - 16) + "px");
  };
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  return (
    <>
      <button ref={trigger} type="button" className="author-trigger" aria-haspopup="dialog"
        aria-expanded={open} aria-controls="author-profile"
        onClick={() => { place(); dialog.current?.showModal(); setOpen(true); }}>
        Autores
      </button>
      <dialog id="author-profile" className="author-profile" ref={dialog} aria-label="Autores"
        onKeyDown={event => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            changeAuthor(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}
        onCancel={event => { event.preventDefault(); close(); }}
        onClick={event => { if (event.target === event.currentTarget) close(); }}>
        <article>
          <div className="author-photo">
            <button type="button" className="author-close" onClick={close} aria-label="Cerrar perfil"><X size={18} /></button>
            <button type="button" className="author-step author-prev" aria-label="Autor anterior" onClick={() => changeAuthor(-1)} />
            <button type="button" className="author-step author-next" aria-label="Autor siguiente" onClick={() => changeAuthor(1)} />
          </div>
          <div className="author-slides" data-direction={direction} data-moving={previous !== -1}>
            {authors.map(({ name, photo, intro, story, experience }, i) => (
              <div className="author-slide" key={name} inert={i !== index}
                data-state={i === index ? "current" : i === previous ? "leaving" : "hidden"}>
                <Image src={photo} alt={`${name} en su taller de arquitectura`} sizes="(max-width: 560px) 90vw, 490px" placeholder="blur" />
                <h2>{name}</h2>
                <p>{intro}</p>
                <p>{story}</p>
                <a href="#pedidos" onClick={close}>Hablemos de tu proyecto <ArrowUpRight size={16} /></a>
                <h3>Trayectoria</h3>
                <ul>
                  {experience.map(({ icon: Icon, studio, role, years }) => (
                    <li key={studio}><Icon size={17} aria-hidden="true" /><strong>{studio}</strong><span>{role}</span><span>{years}</span></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <span className="sr-only" aria-live="polite">{authors[index].name}</span>
        </article>
      </dialog>
    </>
  );
}
