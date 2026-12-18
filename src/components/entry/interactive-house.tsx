"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useSceneExposure } from "./use-scene-exposure";
import type { createModel } from "./studio-model";
import "./house-scene.css";

const sizes = "(max-width: 600px) 125vw, (max-width: 1100px) 110vw, (min-width: 2000px) 1564px, max(1104px, 80vw)";
const lightLayers = ["lamp", "rooms", "entrance", "garden"] as const;

export function InteractiveHouse() {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const model = useRef<ReturnType<typeof createModel> | null>(null);
  const [ready,setReady] = useState(false);
  useSceneExposure(stage);
  useEffect(() => {
    let disposed = false;
    let frame = 0;
    import("./studio-model").then(({createModel})=>{
      if(disposed) return;
      model.current=createModel(canvas.current!,true);
      model.current.show("Render");
      setReady(true);
    }).catch(()=>setReady(false));
    const node=stage.current!;
    // La casa sobresale de la portada y no recibe clics: el puntero se escucha en la portada.
    const zone=node.closest<HTMLElement>(".entry-hero") ?? node;
    let x=0,y=0,tx=0,ty=0;
    const move=()=>{
      x+=(tx-x)*.15;
      y+=(ty-y)*.15;
      model.current?.look(x,y);
      frame=Math.abs(tx-x)+Math.abs(ty-y)>.002?requestAnimationFrame(move):0;
    };
    function aim(e?:PointerEvent){
      if(!model.current || (e && e.pointerType!=="mouse") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const rect=node.getBoundingClientRect();
      // Fuera de la casa (sobre el texto) el giro se queda en su tope.
      tx=e?Math.min(.5,Math.max(-.5,(e.clientX-rect.left)/rect.width-.5)):0;
      ty=e?Math.min(.5,Math.max(-.5,(e.clientY-rect.top)/rect.height-.5)):0;
      if(!frame) frame=requestAnimationFrame(move);
    }
    const reset=()=>aim();
    zone.addEventListener("pointermove",aim);
    zone.addEventListener("pointerleave",reset);
    return ()=>{
      disposed=true;
      cancelAnimationFrame(frame);
      zone.removeEventListener("pointermove",aim);
      zone.removeEventListener("pointerleave",reset);
      model.current?.dispose();
      model.current=null;
    };
  },[]);

  return (
    <div className="house-scene" role="img" aria-label="Casa Patio, vivienda de dos niveles con terraza">
      <div className="house-scene-stage" ref={stage}>
        <canvas ref={canvas} aria-hidden="true" />
        {!ready && <>
          <Image className="house-render house-render-day" src="/images/casa-patio-light.png" alt=""
            sizes={sizes} fill loading="eager" draggable={false} />
          <div className="house-night-exposure" aria-hidden="true">
            <Image className="house-render house-render-unlit" src="/images/casa-patio-light.png"
              alt="" sizes={sizes} fill draggable={false} />
            <Image className="house-render house-render-night" src="/images/casa-patio-dark.png"
              alt="" sizes={sizes} fill draggable={false} />
          </div>
          {lightLayers.map(layer => (
            <Image key={layer} className={`house-render house-render-${layer}`} src="/images/casa-patio-dark.png"
              alt="" sizes={sizes} fill draggable={false} />
          ))}
        </>}
        <span data-house-light-source="" className="house-lamp-source" aria-hidden="true" />
      </div>
    </div>
  );
}
