import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { plantGarden } from "./studio-garden";
import { surfaceMap, batchSolids } from "./studio-surfaces";

// Shared lighting and finish pass for both cameras. Keep the BIM solids intact.
export function studioFinish(scene: T.Scene, sun: T.DirectionalLight, sky: T.HemisphereLight,
  finishes: Map<string, T.MeshLambertMaterial>) {
  const details = new T.Group();
  const plain: T.Object3D[] = [];
  const swaps: [T.Mesh,T.Material,T.Material][] = [];
  const solids:T.Mesh[]=[];
  const oak=surfaceMap(true), stone=surfaceMap(false);
  const paints: Record<string,T.MeshStandardMaterial> = {};
  for(const [name,mat] of finishes) {
    const map = name==="oak"?oak:stone;
    const textured=name!=="frame" && name!=="glass";
    paints[name]=new T.MeshStandardMaterial({color:mat.color,roughness:.79,
      ...(textured?{map,bumpMap:map,bumpScale:name==="oak"?.002:.004}:{})});
  }
  paints.oak.setValues({color:0x99643d,roughness:.51});
  paints.stone.color.set(0xe0dbd2);
  paints.sofa.color.set(0xe6dccd);
  paints.plaster.color.set(0xf1ece5);
  paints.base.color.set(0xbeb6a9);
  paints.grass.color.set(0x514538);
  paints.frame.setValues({color:0x282729,roughness:.36,metalness:.45});
  paints.glass.setValues({transparent:true, opacity:.32,depthWrite:false,roughness:.16,color:0x496279});
  const dusk={value:0}, stairPower={value:0};
  // Reflect a distant canopy and sky in world space without a second camera or HDR download.
  paints.glass.onBeforeCompile=shader=>{
    shader.uniforms.dusk=dusk;
    shader.uniforms.landscape={value:stone};
    shader.fragmentShader="uniform float dusk; uniform sampler2D landscape;\n"+shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 eye = normalize(vViewPosition);
      vec3 ray = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
      float f = pow(1.0 - min(abs(dot(normal,eye)),1.), 3.0);
      vec2 uv = vec2(atan(ray.z,ray.x)*.795775,ray.y);
      float foliage = texture2D(landscape,uv*2.,.85).r-.84;
      float line = texture2D(landscape,vec2(uv.x*.51,.44)).r-.84;
      float horizon = -.055 + .24*line + .125*foliage + .034*sin(uv.x*25.) + .017*cos(uv.x*63.);
      float sky = smoothstep(horizon-.046,horizon+.05,ray.y);
      vec3 cloud = mix(vec3(.72,.75,.79),vec3(.31,.52,.77),smoothstep(-.1,.4,ray.y));
      vec3 reflection = mix(vec3(.052,.072,.059)*(1.+foliage),cloud+foliage*.055,sky);
      outgoingLight = reflection * mix(.84,.063,dusk) + outgoingLight*.16;
      diffuseColor.a = clamp(.24 + .5*f + .105*sky - .125*dusk,.13,.82);
      #include <opaque_fragment>
    `);
  };
  // Positions in the batch are in metres. Fade contact shadows away from each joint.
  for(const m of [paints.stone,paints.plaster,paints.frame,paints.oak,paints.base]) {
    m.onBeforeCompile=shader=>{
      shader.uniforms.stairPower=stairPower;
      shader.vertexShader="varying vec3 world;\n"+shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\nworld = position;");
      shader.fragmentShader="varying vec3 world; uniform float stairPower;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
        float dy = mod(world.y+.012,3.2)-.012;
        vec3 axis = abs(inverseTransformDirection(normal,viewMatrix));
        if (world.y > -.01 && world.y < 6.39) {
          float shade = .62*exp(-dy*5.) + .63*exp(-abs(dy-2.91)*2.9);
          outgoingLight *= 1. - (1.-axis.y)*shade;
          if(world.z < 3.945 && world.x < 5.91 && world.x > -5.78) {
            outgoingLight *= .53;
            float cove=exp(-abs(dy-2.79)*2.6);
            outgoingLight += vec3(.6,.31,.115)*stairPower*cove;
          }
          if(world.z>4.06 && world.z<4.45 && world.x<.2 && world.x>-1.6){
            float washing=exp(-abs(dy-2.82)*1.33);
            outgoingLight += vec3(.28,.12,.039)*stairPower*washing*(.48+.52*axis.z);
          }
        }
        // Fine horizontal reveals on facade panels, paver joints at ground level.
        if(world.x < -3.55 && world.z > 4.07 && world.y > 0. && axis.z>.9){
          float reveal = abs(fract(world.y/1.6)-.5);
          outgoingLight *= .75+.25*smoothstep(.001,.009,reveal);
          outgoingLight *= 1.-.36*exp(-abs(world.x+3.51)*5.);
        }
        if(world.y < -.465 && axis.y>.9){
          vec2 seam = abs(fract(world.xz/vec2(1.33,.86))-.5);
          outgoingLight *= .8+.2*smoothstep(.001,.017,min(seam.x,seam.y));
        }
        if(world.y < .015 && axis.y>.85){
          vec2 beds = vec2(min(abs(world.x+4.5)-2.8,abs(world.x-5.4)-1.7),abs(world.z-6.)-.825);
          float nearBed=length(max(beds,0.));
          outgoingLight *= 1.-.58*exp(-nearBed*5.);
          outgoingLight *= 1.-.44*exp(-abs(world.z-4.)*4.);
          if(world.y>-.46 && world.z>5.32 && abs(world.x-1.)<2.62){
            float tread=mod(6.655-world.z,.4);
            outgoingLight += vec3(.65,.34,.12)*stairPower*exp(-(.4-tread)*12.);
          }
        }
        #include <opaque_fragment>
      `);
    };
  }
  const keys = new Map(Array.from(finishes,([name,m])=>[m,name]));
  for (const obj of scene.children) {
    if (!(obj instanceof T.Mesh)) continue;
    const name=keys.get(obj.material);
    if (!name) continue;
    if (name==="glass") {
      swaps.push([obj,obj.material,paints.glass]);
      continue;
    }
    plain.push(obj);
    // Schematic vegetation, furniture and upper door are replaced in Render only.
    if (obj.geometry.type==="DodecahedronGeometry" || name==="sofa" ||
        (name==="oak" && (obj.position.z>5 || obj.position.z===2.65 ||
        (obj.position.y>3.2 && obj.position.z===3.96)))) continue;
    const part=new T.Mesh(obj.geometry,paints[name]);
    part.position.copy(obj.position);
    part.scale.copy(obj.scale);
    solids.push(part);
  }
  scene.add(details);
  const cube = new T.BoxGeometry();
  const shade=new T.SphereGeometry(.5,20,12);
  const cushion=new RoundedBoxGeometry(1,1,1,1,.16);
  const bulb = new T.MeshBasicMaterial({color:0xffdfa3});
  const led = new T.MeshBasicMaterial({color:0xffc675});
  function block(mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number) {
    const part=new T.Mesh(mat===bulb?shade:mat===paints.sofa?cushion:cube,mat);
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    solids.push(part);
    return part;
  }
  const color=new T.Color();
  const lights:T.PointLight[]=[];
  function light(x:number,y:number,z:number,power:number,range:number,delay:number) {
    const lamp=new T.PointLight(0xffc184,0,range,1.65);
    lamp.position.set(x,y,z);
    lamp.userData={power,delay};
    details.add(lamp);
    lights.push(lamp);
  }
  const {frame,sofa,oak:timber}=paints;
  for(const y of [0,3.2]) {
    // Recessed soffit, curtain folds, cushions and a pendant over the lounge.
    block(timber,1.6,y+2.892,1.8,8.7,.03,5.75);
    block(frame,2.1,y+.03,4.01,7.6,.06,.1);
    block(frame,2.1,y+2.84,4.01,7.6,.09,.1);
    block(frame,5.96,y+1.44,4,.1,2.88,.1);
    for(let i=0;i<15;i++) block(sofa,1+i*.054,y+1.43,3.77,.086,2.84,.12+.09*Math.sin(i*1.7));
    if(y){
      // Upholstered headboard and bedside light behind the balustrade.
      block(timber,3.78,y+.22,1.36,2.56,.38,2.24);
      block(sofa,3.78,y+.54,1.36,2.56,.34,2.24);
      block(sofa,3.78,y+.76,.31,2.78,1.28,.23);
      for(const x of [3.22,4.34]) block(sofa,x,y+.89,.71,1.04,.32,.61).rotation.x=.42;
      block(sofa,3.78,y+.68,1.82,2.61,.18,1.46);
      block(timber,5.37,y+.29,.7,.59,.56,.65);
      block(frame,5.37,y+.77,.7,.05,.41,.05);
      block(bulb,5.37,y+1.06,.7,.47,.42,.47);
    } else {
      block(timber,3.6,y+.135,1.4,2.96,.24,.96);
      for(let i=0;i<3;i++){
        block(sofa,2.62+i*.98,y+.35,1.44,.98,.27,1.02);
        block(sofa,2.62+i*.98,y+.67,1.05,.99,.61,.29).rotation.x=-.18;
      }
      for(const x of [2.47,4.7]){
        block(sofa,x,y+.68,1.39,.5,.53,.22).rotation.set(-.38,.1,x<3?-.24:.28);
        block(frame,x+.28,y+.19,2.65,.036,.34,.52);
      }
    }
    block(frame,2.15,y+2.29,3.1,.08,.12,.08);
    if(!y) block(timber,3.6,y+.329,2.65,1.9,.058,.68);
    block(sofa,3.5,y+.025,2.1,4.3,.04,2.8);
    block(frame,3.5,y+1.56,-.98,2.45,1.3,.08);
    block(timber,3.5,y+.44,-.68,3.6,.4,.62);
    for(let j=0;j<7;j++) block(timber,1.45+j*.12,y+1.5,-.94,.06,2.8,.12);
    if(!y) for(const x of [2.12,5.08]) block(sofa,x,y+.36,1.44,.2,.62,1.06);
    if(!y) block(frame,3.6,y+.36,2.65,1.88,.05,.65);
    if(!y) block(sofa,3.94,y+.42,2.65,.39,.07,.31);
    block(frame,2.15,y+2.53,3.1,.018,.78,.018);
    block(bulb,2.15,y+2.07,3.1,.52,.41,.52);
    block(led,2.15,y+2.76,-.93,6.9,.036,.05);
    light(2.15,y+2.05,3.1,8,4.8,y?0:.14);
    light(4.54,y+2.28,1.5,11,5.7,.18);
    light(-.94,y+.24,4.77,1.3,2.8,.36);
    for(const x of [-5,-2,1,4,5.7]) block(led,x,y+2.875,4.4,.095,.03,.095);
  }
  for(let i=0;i<12;i++) block(frame,-5.8+i*1.04,6.24,4.73,.008,.28,.012);
  for(let i=0;i<9;i++) block(frame,6.33,6.24,-4+i*1.05,.01,.28,.009);
  for(const y of [0,3.2]) {
    if(!y) block(timber,.53,y+1.43,4.07,1.02,2.86,.12);
    if(!y) block(frame,.85,y+1.32,4.17,.035,1.18,.06);
    for(let i=0;i<17;i++) block(timber,6.29,y+1.46,-2.28+i*.13,.13,2.9,.06);
  }
  for(let i=0;i<3;i++) block(led,1,-.345+i*.15,6.655-i*.4,5.15,.025,.025);
  light(1,.52,5.28,1.45,3.6,.53);
  light(-5.08,.47,6.32,10,5.5,.58);
  light(5.2,.52,6.76,3.4,3.5,.58);
  // Slender balcony fixings and roof edging.
  for(let i=0;i<6;i++) block(frame,-1.18+i*1.395,3.7,4.68,.014,.99,.055);
  block(frame,3,3.22,4.68,8.4,.045,.067);
  for(const x of [-6.24,6.24]) block(paints.stone,x,6.47,.25,.16,.14,8.95);
  for(const z of [-4.135,4.645]) block(paints.stone,0,6.47,z,12.35,.14,.16);
  for(const x of [-4.5,5.4]) block(paints.stone,x,-.32,6,x<0?5.64:3.44,.32,1.69);
  // Small additive lamp halos, with no full-screen bloom pass.
  const pixels=new Uint8Array(64*64*4);
  for(let i=0;i<4096;i++){
    const r=Math.hypot((i%64)-31.5,(i>>6)-31.5)/32;
    pixels.set([255,255,255,255*Math.max(0,1-r)**3],4*i);
  }
  const glow=new T.DataTexture(pixels,64,64);
  glow.magFilter=T.LinearFilter;
  glow.needsUpdate=true;
  const halo=new T.SpriteMaterial({map:glow,color:0xffb667,blending:T.AdditiveBlending,depthWrite:false});
  for(const [x,y,z] of [[2.15,2.07,3.1],[2.15,5.27,3.1],[5.37,4.26,.7]]){
    const sprite=new T.Sprite(halo);
    sprite.position.set(x,y,z);
    sprite.scale.setScalar(2.15);
    sprite.renderOrder=2;
    details.add(sprite);
  }
  const disposeSolids=batchSolids(details,solids,timber);
  solids.length=0;
  const disposeGarden=plantGarden(details);
  // Technical views reuse the finished mesh. Build outlines only in the BIM viewer.
  const outlines=new T.Group();
  const ink=new T.LineBasicMaterial({transparent:true,depthWrite:false});
  const clay=new T.MeshLambertMaterial({side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
  const metal=new T.MeshLambertMaterial();
  const planting=new T.MeshLambertMaterial({side:T.DoubleSide});
  const surfaces=new Map<T.Mesh,T.Material>();
  const strokes:T.EdgesGeometry[]=[];
  function prepareDrawing(){
    if(surfaces.size) return;
    for(const obj of details.children){
      if(!(obj instanceof T.Mesh)) continue;
      surfaces.set(obj,obj.material);
      if(obj instanceof T.InstancedMesh || obj.material===sofa || obj.material===bulb) continue;
      const geometry=new T.EdgesGeometry(obj.geometry,30);
      strokes.push(geometry);
      outlines.add(new T.LineSegments(geometry,ink));
    }
    scene.add(outlines);
  }
  sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:.1,far:55});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.018;
  sun.shadow.bias=-.00015;
  sun.shadow.radius=3;
  return {
    show(render:boolean) {
      if(!render) prepareDrawing();
      plain.forEach(o=>o.visible=false);
      for(const [mesh,base,finish] of swaps){
        mesh.material=render?finish:base;
        mesh.children[0].visible=!render;
      }
      outlines.visible=!render;
      if(render) surfaces.forEach((mat,mesh)=>mesh.material=mat);
      sun.position.set(-13,12,10);
    },
    drawing(material:boolean,dark:boolean){
      surfaces.forEach((mat,mesh)=>{
        if(material) mesh.material=mat;
        else if(mesh instanceof T.InstancedMesh) mesh.material=planting;
        else mesh.material=mat===frame?metal:clay;
      });
      clay.color.set(dark?0x536477:0xf0f2f5);
      metal.color.set(dark?0x8fa6b9:0x596878);
      planting.color.set(dark?0x668077:0xb7c3c0);
      ink.color.set(dark?0xc9d7e4:0x324151);
      ink.opacity=material?.28:.68;
      sky.color.set(0xf6faff);
      sky.groundColor.set(0xc9ccd1);
      sky.intensity=1.95;
      sun.intensity=material?(dark?1.65:2.25):1.6;
      sun.color.set(0xfffaf4);
    },
    exposure(night:number,power:number,day:boolean){
      dusk.value=night;
      sky.color.set(0xe1ecff).lerp(color.set(0xb4ceff),night);
      sky.groundColor.set(0xc4b29c);
      sky.intensity=1.35-.98*night;
      sun.intensity=3.95-3.17*night;
      sun.color.set(0xfff1d9).lerp(color.set(0xaac8ff),night);
      const ramp=(delay:number)=>T.MathUtils.smoothstep(day?1-power:power,delay,delay+.38);
      const strength=(delay:number)=>day?1-ramp(delay):ramp(delay);
      halo.opacity=.5*strength(0);
      stairPower.value=strength(.53);
      for(const light of lights) light.intensity=light.userData.power*strength(light.userData.delay);
      bulb.color.set(0xc7bba5).lerp(color.set(0xffefd9),strength(0));
      led.color.set(0x51483f).lerp(color.set(0xffd99c),strength(.46));
    },
    dispose(){
      for(const obj of [ink,clay,metal,planting,...strokes]) obj.dispose();
      sun.shadow.dispose();
      disposeGarden();
      disposeSolids();
      for(const obj of [oak,stone,cube,bulb,led,halo,glow,shade,cushion,...Object.values(paints)]) obj.dispose();
    },
  };
}
