"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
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

const StudioDrawing = dynamic(()=>import("./studio-drawings"), {ssr:false});

function DrawingSheet({view}:{view:string}){
  const [zoom,setZoom]=useState(1);
  const viewport=useRef<HTMLDivElement>(null);
  function resize(next:number){
    const node=viewport.current!;
    const x=(node.scrollLeft+node.clientWidth/2)/zoom;
    const y=(node.scrollTop+node.clientHeight/2)/zoom;
    setZoom(next);
    requestAnimationFrame(()=>{
      node.scrollLeft=x*next-node.clientWidth/2;
      node.scrollTop=y*next-node.clientHeight/2;
    });
  }
  return <>
    <div className="bim-sheet" ref={viewport} tabIndex={zoom>1?0:-1} role="region" aria-label={view}
      data-zoomed={zoom>1}
      onPointerDown={e=>{
        if(zoom>1 && e.pointerType==="mouse" && e.button===0) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        if(e.pointerType==="mouse" && e.currentTarget.hasPointerCapture(e.pointerId)){
          e.currentTarget.scrollBy(-e.movementX,-e.movementY);
        }
      }}>
      <div style={{width:zoom*100+"%",height:zoom*100+"%"}}><StudioDrawing view={view}/></div>
    </div>
    <div className="bim-actions">
      <button aria-label="Restablecer vista" onClick={()=>resize(1)}><RotateCcw size={16}/></button>
      <button aria-label="Acercar" disabled={zoom>=4} onClick={()=>resize(Math.min(4,zoom*1.4))}><Plus size={17}/></button>
      <button aria-label="Alejar" disabled={zoom<=1} onClick={()=>resize(Math.max(1,zoom/1.4))}><Minus size={17}/></button>
    </div>
  </>;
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
    });
    // Prepare the second WebGL context while the floor plan is on screen.
    observer.observe(canvas.current!.parentElement!);
    const update = () => {
      const {top,height} = node.getBoundingClientRect();
      if (top > innerHeight || top + height < 0) setManual(null);
      const pinStyle = getComputedStyle(node.firstElementChild!);
      // Sin visor fijo (celular, poca altura o movimiento reducido) la vista solo cambia al tocar.
      if (pinStyle.position !== "sticky") return;
      const distance = height - node.firstElementChild!.clientHeight;
      const pin = parseFloat(pinStyle.top) || 0;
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
              {!rotate && <DrawingSheet key={view.name} view={view.name}/>}
              {index===2 && <div className="bim-finishes">
                {["Concreto","Roble","Vidrio","Aluminio"].map((label,i)=><span key={label}>
                  <i style={{background:["#c9c1b7","#a56c41","#91acbd","#383a3d"][i]}}/>{label}
                </span>)}
              </div>}
              <canvas ref={canvas} hidden={!rotate} tabIndex={rotate?0:-1} aria-label="Modelo de la vivienda. Arrastra o usa las flechas para girar."
                style={{touchAction:rotate?"none":"auto",cursor:rotate?"grab":"default"}}
                onPointerDown={e=>{if(rotate){setManual(index); e.currentTarget.setPointerCapture(e.pointerId);}}}
                onPointerMove={e=>{if(rotate && e.currentTarget.hasPointerCapture(e.pointerId)) model.current?.rotate(-e.movementX*.009,e.movementY*.009);}}
                onKeyDown={e=>{
                  if(!rotate || !e.key.startsWith("Arrow")) return;
                  e.preventDefault();
                  model.current?.rotate(e.key==="ArrowLeft"?-.15:e.key==="ArrowRight"?.15:0,e.key==="ArrowUp"?.1:e.key==="ArrowDown"?-.1:0);
                }}/>
              {rotate && !(index===3 && status==="unavailable") && status!=="ready" && <span role="status">{status==="loading"?"Cargando modelo…":"El modelo requiere WebGL 2. Puedes consultar Planta y Render."}</span>}
              {index===3 && status==="unavailable" && <div className="bim-render">
                <Image src="/images/casa-patio-light.png" alt="Casa Patio de día" fill sizes="80vw"/>
                <Image src="/images/casa-patio-dark.png" alt="" fill sizes="80vw"/>
              </div>}
              {rotate && status==="ready" && <div className="bim-actions">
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
