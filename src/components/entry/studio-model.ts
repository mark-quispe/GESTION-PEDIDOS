import * as T from "three";
import { studioFinish } from "./studio-finish";

// Illustrative model in metres. Front faces +Z, floor levels at 0 and 3.2.
export function createModel(canvas: HTMLCanvasElement, hero = false) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const compact=matchMedia("(max-width: 720px)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, hero || compact ? 1.5 : 2));
  renderer.shadowMap.autoUpdate=false;
  const perspective=new T.PerspectiveCamera(28,1,.1,160);
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-10, 10, 7, -7, .1, 120);
  const geometry = new T.BoxGeometry();
  const edges = new T.EdgesGeometry(geometry);
  const ink = new T.LineBasicMaterial({ color: 0x465160, transparent: true, opacity: .65 });
  const palette = { stone: 0xc3baae, plaster: 0xf3eee5, oak: 0xb67b45, frame: 0x34383a,
    glass: 0x7196a4, grass: 0x88936b, base: 0xb8b6af, sofa: 0xd7cab5 };
  type Finish = keyof typeof palette;
  const graphite: Record<Finish, number> = {
    stone: 0x485360, plaster: 0x272e38, oak: 0x536274, frame: 0x748599,
    glass: 0x7295ac, grass: 0x394850, base: 0x414c5a, sofa: 0x455366,
  };
  const finishes = new Map<Finish, T.MeshLambertMaterial>();
  function box(x: number, y: number, z: number, w: number, h: number, d: number, kind: Finish = "stone") {
    let mat = finishes.get(kind);
    if (!mat) {
      mat = new T.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: 1,
        polygonOffsetUnits: 1, transparent: kind === "glass", opacity: kind === "glass" ? .32 : 1 });
      finishes.set(kind, mat);
    }
    const mesh = new T.Mesh(geometry, mat);
    mesh.scale.set(w,h,d);
    mesh.position.set(x,y+h/2,z);
    mesh.add(new T.LineSegments(edges, ink));
    scene.add(mesh);
  }
  box(0,-.69,1,16,.22,13,"base");
  box(0,-.47,0,12.4,.47,8.4);
  box(0,-.46,4.8,12.4,.46,1.2);
  for (let i=0;i<3;i++) box(1,-.46,6.45-i*.4,5.2,.15*(i+1),.4);
  const crown = new T.DodecahedronGeometry(1);
  for (const x of [-4.5,5.4]) {
    box(x,-.47,6,x<0?5.6:3.4,.35,1.65,"grass");
    for(let j=0;j<12;j++) {
      const bush = new T.Mesh(crown,finishes.get("grass"));
      bush.position.set(x+(j-6)*.23,-.06,6+.28*Math.cos(j*4));
      bush.scale.set(.36,.4+.16*Math.sin(j*2),.38);
      scene.add(bush);
    }
  }
  box(-4.85,0,5.9,.14,2.4,.14,"oak");
  for(let i=0;i<6;i++) {
    const leaves = new T.Mesh(crown,finishes.get("grass"));
    leaves.scale.set(1,.95,.9);
    leaves.position.set(-4.85+.72*Math.cos(i),2.6+.46*Math.sin(2*i),5.9+.5*Math.sin(i));
    scene.add(leaves);
  }
  for (const y of [0,3.2]) {
    box(0,y,-3.9,12,3,.2,"plaster");
    box(-5.9,y,0,.2,3,8);
    box(-3.8,y,3.9,4.2,3,.2);
    box(5.9,y,-2,.2,3,4);
    box(-1.6,y,1,.16,3,5.9,"plaster");
    box(2,y,-1.1,5,3,.15,"plaster");
    box(0,y+2.91,.25,12.65,.29,8.95);
    box(-4.65,y,4.02,2.28,2.91,.14);
    box(-2.62,y,4,1.72,2.91,.1,"frame");
    box(-2.62,y+.12,4.06,1.58,2.65,.04,"glass");
    for (let j=0;j<6;j++) {
      box(-.98+1.26*j,y,4,1.24,2.91,.04,"glass");
      box(-1.61+1.26*j,y,4,.07,2.91,.1,"frame");
    }
    for (let j=0;j<3;j++) {
      box(5.96,y,.67+j*1.33,.04,2.91,1.32,"glass");
      box(5.96,y,1.33+j*1.33,.09,2.91,.07,"frame");
    }
    for(let i=0;i<13;i++) box(-1.48+i*.135,y,4.14,.07,2.91,.22,"oak");
    box(.05,y,3.96,.96,2.88,.08,"oak");
    box(3.6,y,1.4,3,.45,1,"sofa");
    box(3.6,y+.45,1,3,.45,.22,"sofa");
    box(3.6,y,2.65,1.8,.34,.6,"oak");
  }
  box(-6.09,0,0,.18,6.4,8.9);
  box(6.13,3.2,-1,.28,2.91,2.9,"oak");
  box(-4.65,3.2,4.32,2.28,2.9,.18);
  box(6.57,2.91,1.9,1.3,.29,5.7);
  box(7.18,3.2,1.9,.05,1,5.7,"glass");
  box(3.0,3.2,4.68,8.4,1,.05,"glass");
  box(3.0,4.18,4.68,8.4,.04,.06,"frame");
  box(7.18,4.18,1.9,.06,.04,5.7,"frame");
  for(let i=0;i<16;i++) box(-4.6,0,2.7-i*.32,1.3,.2*(i+1),.32,"oak");
  const sky = new T.HemisphereLight(0xffffff,0xb3bdce,1.8);
  scene.add(sky);
  const sunlight = new T.DirectionalLight(0xfff6e7,2.1);
  sunlight.position.set(-5,9,6);
  scene.add(sunlight);
  let finish: ReturnType<typeof studioFinish> | undefined;
  const page=canvas.closest<HTMLElement>(".entry-page")!;
  const source=canvas.parentElement?.querySelector<HTMLElement>("[data-house-light-source]");
  const lamp=new T.Vector3();
  let yaw = .61, pitch = .38, zoom = 1, view = "";
  // Start at facade height for Render. Preserve a manually orbited camera across views.
  let orbited=false;
  let visible=true;
  const visibility=new IntersectionObserver(([entry])=>{
    const resume=entry.isIntersecting && !visible;
    visible=entry.isIntersecting;
    if(resume) draw();
  },{rootMargin:"64px"});
  visibility.observe(canvas);
  function draw() {
    if(!visible) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || w!==width || h!==height) return;
    if(!finish || view==="Planta" || view==="Alzado" || view==="Corte") return;
    const a = yaw, b = pitch;
    const half = Math.max(4.05*Math.cos(b)+10.3*Math.sin(b), 10.9*h/w)/zoom;
    camera.top = half;
    camera.bottom = -half;
    camera.right = half*w/h;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    camera.position.set(38*Math.sin(a)*Math.cos(b), 2.8+38*Math.sin(b), 1+38*Math.cos(a)*Math.cos(b));
    camera.lookAt(0,2.8,1);
    canvas.parentElement?.style.setProperty("--cube", `rotateX(${-b}rad) rotateY(${-a}rad)`);
    if(view==="Render"){
      const css=getComputedStyle(page);
      const day=document.documentElement.dataset.theme==="light";
      const night=Number(css.getPropertyValue("--entry-night"));
      finish.exposure(hero ? T.MathUtils.smoothstep(night,.21,.79) : night,Number(css.getPropertyValue("--entry-lamps")),day);
      // Keep the horizontal framing when the hero extends below the plinth.
      const halfHeight=hero?5.35*2.2*h/w:Math.max(5.28*Math.cos(b)+11*Math.sin(b),11.6*h/w)/zoom;
      const distance=7+halfHeight*3.7;
      perspective.aspect=w/h;
      perspective.fov=2*Math.atan(halfHeight/distance)*180/Math.PI;
      perspective.position.set(distance*Math.sin(a)*Math.cos(b),2.8+distance*Math.sin(b),1+distance*Math.cos(a)*Math.cos(b));
      // The front edge of the plinth projects further than the roof at low angles.
      perspective.lookAt(0,hero?2.33:2.8-.8*Math.cos(b),1);
      perspective.updateProjectionMatrix();
      renderer.render(scene,perspective);
      if(source){
        lamp.set(2.15,5.27,3.1).project(perspective);
        source.style.left=(lamp.x+1)*50+"%";
        source.style.top=(1-lamp.y)*50+"%";
      }
    } else {
      const dark = document.documentElement.dataset.theme === "dark";
      const material = view === "Materiales";
      finishes.forEach((mat,key) => {
        if (material) mat.color.set(palette[key]).multiplyScalar(dark ? .62 : 1);
        else mat.color.set(dark ? graphite[key] : key === "glass" ? 0x9abaca : 0xe8edf2);
      });
      ink.color.set(dark ? 0xc0cfde : 0x465160);
      ink.opacity = material ? .21 : .65;
      finish.exposure(0,0,false);
      finish.drawing(material,dark);
      renderer.render(scene,camera);
    }
  }
  let lightingFrame=0;
  const theme=new MutationObserver(()=>{
    if(view!=="Render"){ draw(); return; }
    cancelAnimationFrame(lightingFrame);
    const end=performance.now()+(matchMedia("(prefers-reduced-motion: reduce)").matches?0:1750);
    const update=()=>{
      if(view!=="Render")return;
      draw();
      if(performance.now()<end) lightingFrame=requestAnimationFrame(update);
    };
    lightingFrame=requestAnimationFrame(update);
  });
  theme.observe(document.documentElement,{attributeFilter:["data-theme"]});
  let width=canvas.clientWidth, height=canvas.clientHeight;
  if(width && height) renderer.setSize(width,height,false);
  const observer = new ResizeObserver(() => {
    if(width===canvas.clientWidth && height===canvas.clientHeight) return;
    width=canvas.clientWidth;
    height=canvas.clientHeight;
    if(!width || !height) return;
    renderer.setSize(width,height,false);
    draw();
  });
  observer.observe(canvas);
  let frame = 0;
  return {
    show(next: string) {
      cancelAnimationFrame(frame);
      scene.scale.y = 1;
      if(next==="Planta" || next==="Alzado" || next==="Corte"){view=next;return;}
      if (next === "Modelo 3D" && view === "Planta" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const start = performance.now();
        const rise = (now:number) => {
          const t = T.MathUtils.clamp((now-start)/520,0,1);
          scene.scale.y = 1-.95*(1-t)**3;
          // Avoid freezing the shadow at the compressed height of the first frame.
          renderer.shadowMap.enabled=t===1;
          renderer.shadowMap.needsUpdate=t===1;
          draw();
          if (t<1) frame=requestAnimationFrame(rise);
        };
        rise(start);
      }
      view = next;
      // Build the shared geometry once, on the first spatial view.
      finish ??= studioFinish(scene,sunlight,sky,finishes);
      if(finish && compact) sunlight.shadow.mapSize.set(1024,1024);
      finish?.show(view==="Render");
      renderer.shadowMap.enabled=scene.scale.y===1;
      renderer.shadowMap.needsUpdate=scene.scale.y===1;
      if(hero){ yaw=.68; pitch=.105; }
      else if(!orbited) pitch=view==="Render"?.14:.38;
      zoom = 1;
      draw();
    },
    rotate(dx:number,dy:number) { orbited=true; yaw+=dx; pitch=T.MathUtils.clamp(pitch+dy,.02,1.38); draw(); },
    look(x:number,y:number){ yaw=.68+x*.31; pitch=.105+y*.13; draw(); },
    scale(factor:number) { zoom=T.MathUtils.clamp(zoom*factor,.65,2.5); draw(); },
    reset() { orbited=false; yaw=.61; pitch=view==="Render"?.14:.38; zoom=1; draw(); },
    dispose() {
      visibility.disconnect();
      theme.disconnect();
      cancelAnimationFrame(lightingFrame);
      finish?.dispose();
      cancelAnimationFrame(frame);
      observer.disconnect();
      crown.dispose();
      geometry.dispose();
      edges.dispose();
      ink.dispose();
      finishes.forEach(m=>m.dispose());
      renderer.dispose();
    },
  };
}
