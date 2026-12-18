"use client";

import Image from "next/image";
import { useRef } from "react";
import { ArrowUpRight, Box, DraftingCompass, Layers, X } from "lucide-react";
import portrait from "./author-portrait.png";
import "./author-profile.css";

const experience = [
  { icon: DraftingCompass, studio: "Taller Patio", role: "Dirección de diseño", years: "2022 – hoy" },
  { icon: Layers, studio: "Línea Sur", role: "Visualización 3D", years: "2019 – 2022" },
  { icon: Box, studio: "Casa de Cartón", role: "Maquetismo", years: "2016 – 2019" },
];

export function AuthorProfile() {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  return (
    <>
      <button type="button" className="author-trigger" aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}>
        <span>Sobre el </span>autor
      </button>
      <dialog className="author-profile" ref={dialog} aria-labelledby="author-name"
        onClick={event => { if (event.target === event.currentTarget) close(); }}>
        <article>
          <header>
            <a href="#servicios" onClick={close}>Servicios</a>
            <strong>Sobre el autor</strong>
            <button type="button" onClick={close} aria-label="Cerrar perfil"><X size={18} /></button>
          </header>
          <Image src={portrait} alt="Mateo Rivas en su taller de arquitectura" sizes="(max-width: 560px) 90vw, 490px" />
          <h2 id="author-name">Mateo Rivas</h2>
          <p>Diseño viviendas y espacios de encuentro en Lima. Mi primer taller fue la mesa del comedor, donde hacía maquetas de las casas de mi barrio con cartón de cajas de zapatos.</p>
          <p>Todavía empiezo cada proyecto con una maqueta. La giro junto a la ventana para ver cómo entra la luz. Después paso al plano y al modelo digital para estudiar los recorridos y afinar los detalles.</p>
          <a href="#pedidos" onClick={close}>Hablemos de tu proyecto <ArrowUpRight size={16} /></a>
          <h3>Trayectoria</h3>
          <ul>
            {experience.map(({ icon: Icon, studio, role, years }) => (
              <li key={studio}><Icon size={17} aria-hidden="true" /><strong>{studio}</strong><span>{role}</span><span>{years}</span></li>
            ))}
          </ul>
        </article>
      </dialog>
    </>
  );
}
