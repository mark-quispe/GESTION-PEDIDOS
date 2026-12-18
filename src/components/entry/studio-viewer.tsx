"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Aperture, Box, Columns3, Cuboid, GalleryVerticalEnd, Grid2x2, Layers, Minus, Plus, RotateCcw, Slice, SwatchBook } from "lucide-react";
import type { createModel } from "./studio-model";
import "./studio-viewer.css";

const views = [
  { name: "Planta", icon: Grid2x2, type: "Nivel 01" },
  { name: "Modelo 3D", icon: Box, type: "Axonometría" },
  { name: "Materiales", icon: SwatchBook, type: "Acabados" },
  { name: "Render", icon: Aperture, type: "Perspectiva" },
  { name: "Alzado", icon: Columns3, type: "Fachada sur" },
  { name: "Corte", icon: Slice, type: "Sección A–A" },
];

function FloorPlan() {
  return (
    <svg viewBox="0 0 820 540" className="bim-plan" aria-label="Planta ilustrativa de la vivienda" role="img">
      <g fill="none" stroke="currentColor">
        <path opacity=".4" strokeDasharray="10 6 2 6" d="M110 28V512M330 28V512M710 28V512M56 70H764M56 316H764M56 470H764"/>
        <path d="M110 43H710M105 48l10-10M325 48l10-10M705 48l10-10M78 70V470M73 75l10-10M73 475l10-10"/>
        <path fill="var(--entry-surface)" stroke="none" d="M110 70H710V470H110Z"/>
        <path strokeWidth="8" d="M710 270V70H110V470H330V190M395 215H640M330 215H110M504 70V215"/>
        <path stroke="var(--entry-muted)" strokeWidth="3" d="M330 470H710V270M330 465H710V270"/>
        <path d="M380 470v-50a50 50 0 0 1 50 50M143 256h70v180h-70zM178 420V274l-6 8m6-8 6 8"/>
        {Array.from({length:15},(_,i)=><path key={i} d={`M143 ${266+i*11}h70`}/>)}
        <g fill="var(--desk)">
          <rect x="514" y="315" width="150" height="48" rx="5"/>
          <rect x="514" y="315" width="150" height="11" rx="4"/>
          <rect x="544" y="388" width="90" height="30" rx="4"/>
          <path d="M530 90h155v98h-28v-70H530Z"/>
          <rect x="152" y="100" width="94" height="81"/>
          <path d="M174 100v81"/>
        </g>
      </g>
      <g textAnchor="middle" fill="currentColor" fontSize="14">
        <text x="220" y="35">4.40</text><text x="520" y="35">7.60</text>
        <text transform="translate(67 270) rotate(-90)">8.00</text>
        <text x="410" y="503">12.00 m</text><text x="565" y="288">SALA</text>
        <text x="586" y="164">COCINA</text><text x="410" y="153">BAÑO</text>
        <text x="224" y="203">DORMITORIO</text><text x="406" y="402">INGRESO</text>
      </g>
    </svg>
  );
}

export function StudioViewer() {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const model = useRef<ReturnType<typeof createModel> | null>(null);
  const [step,setStep] = useState(0);
  const [manual,setManual] = useState<number | null>(null);
  const [status,setStatus] = useState("loading");
  const index = manual ?? step;
  const view = views[index];
  const rotate = index >= 1 && index <= 3;
  const technical = rotate || index > 3;

  useEffect(() => {
    const node = section.current!;
    let disposed = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      import("./studio-model").then(({createModel}) => {
        if (disposed) return;
        model.current = createModel(canvas.current!);
        setStatus("ready");
      }).catch(() => { if (!disposed) setStatus("unavailable"); });
    }, {rootMargin:"500px"});
    observer.observe(node);
    const update = () => {
      const {top,height} = node.getBoundingClientRect();
      if (top > innerHeight || top + height < 0) setManual(null);
      const distance = height - node.firstElementChild!.clientHeight;
      const pin = parseFloat(getComputedStyle(node.firstElementChild!).top) || 0;
      if (distance > 0) setStep(Math.max(0,Math.min(3,Math.floor((pin-top)/distance*4))));
    };
    update();
    window.addEventListener("scroll",update,{passive:true});
    window.addEventListener("resize",update);
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener("scroll",update);
      window.removeEventListener("resize",update);
      model.current?.dispose();
      model.current = null;
    };
  },[]);
  useEffect(() => { model.current?.show(view.name); },[view,status]);

  return (
    <section id="modelo" className="bim entry-wrap" ref={section} aria-labelledby="bim-title">
      <div className="bim-pin" data-exposure-zone="">
        <header><h2 id="bim-title">Del concepto al modelo.</h2>
        </header>
        <div className="bim-window">
          <div className="bim-bar"><Cuboid size={20}/> Casa Patio <span>/</span> Arquitectura
            <small>Vista interactiva · BIM</small>
          </div>
          <div className="bim-tools">
            {views.slice(0,4).map(({name,icon:Icon},i)=>
              <button key={name} aria-pressed={i===index} onClick={()=>setManual(i)}><Icon size={17}/>{name}</button>)}
          </div>
          <div className="bim-body">
            <aside>
              <strong><Layers size={15}/> Propiedades</strong>
              <dl><dt>Vista</dt><dd>{view.type}</dd><dt>Niveles</dt><dd>2</dd>
                <dt>Altura</dt><dd>6,40 m</dd><dt>Disciplina</dt><dd>Arquitectura</dd></dl>
              <strong><GalleryVerticalEnd size={15}/> Navegador de proyecto</strong>
              {views.map(({name,icon:Icon},i)=><button key={name} aria-pressed={index===i} onClick={()=>setManual(i)}><Icon size={14}/>{name}</button>)}
            </aside>
            <div className="bim-stage" data-render={index===3}>
              {index===0 && <FloorPlan/>}
              <canvas ref={canvas} hidden={!technical} tabIndex={rotate?0:-1} aria-label="Modelo de la vivienda. Arrastra o usa las flechas para girar."
                style={{touchAction:rotate?"none":"auto",cursor:rotate?"grab":"default"}}
                onPointerDown={e=>{if(rotate){setManual(index); e.currentTarget.setPointerCapture(e.pointerId);}}}
                onPointerMove={e=>{if(rotate && e.currentTarget.hasPointerCapture(e.pointerId)) model.current?.rotate(-e.movementX*.009,e.movementY*.009);}}
                onKeyDown={e=>{
                  if(!rotate || !e.key.startsWith("Arrow")) return;
                  e.preventDefault();
                  model.current?.rotate(e.key==="ArrowLeft"?-.15:e.key==="ArrowRight"?.15:0,e.key==="ArrowUp"?.1:e.key==="ArrowDown"?-.1:0);
                }}/>
              {technical && !(index===3 && status==="unavailable") && status!=="ready" && <span role="status">{status==="loading"?"Cargando modelo…":"El modelo requiere WebGL 2. Puedes consultar Planta y Render."}</span>}
              {index===3 && status==="unavailable" && <div className="bim-render">
                <Image src="/images/casa-patio-light.png" alt="Casa Patio de día" fill sizes="80vw"/>
                <Image src="/images/casa-patio-dark.png" alt="" fill sizes="80vw"/>
              </div>}
              {technical && status==="ready" && <div className="bim-actions">
                <button aria-label="Restablecer vista" title="Restablecer vista" onClick={()=>model.current?.reset()}>
                  <span className="bim-cube" aria-hidden="true"><i/><i/><i/><i/><i/><i/></span>
                </button>
                <button aria-label="Acercar" onClick={()=>model.current?.scale(1.2)}><Plus size={17}/></button>
                <button aria-label="Alejar" onClick={()=>model.current?.scale(1/1.2)}><Minus size={17}/></button>
              </div>}
            </div>
          </div>
          <footer><span>Modelo ilustrativo</span>
            <select aria-label="Vista del proyecto" value={index} onChange={e=>setManual(Number(e.target.value))}>
              {views.map(({name},i)=><option key={name} value={i}>{name}</option>)}
            </select>
            {manual!==null && <button onClick={()=>setManual(null)}><RotateCcw size={13}/> Auto</button>}
            <span>{rotate?"Arrastra para girar":view.type}</span>
          </footer>
        </div>
      </div>
    </section>
  );
}
