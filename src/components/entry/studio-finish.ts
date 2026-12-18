import * as T from "three";

// Shared lighting and finish pass for both cameras. Keep the BIM solids intact.
export function studioFinish(scene: T.Scene, sun: T.DirectionalLight, sky: T.HemisphereLight,
  finishes: Map<string, T.MeshLambertMaterial>) {
  const details = new T.Group();
  const plain: T.Object3D[] = [];
  const swaps: [T.Mesh,T.Material,T.Material][] = [];
  let seed = 71;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function grain(wood: boolean) {
    const data = new Uint8Array(512*512*4);
    for(let i=0;i<512*512;i++){
      const x=i%512, y=i>>9;
      const vein = Math.sin(x*.8+Math.sin(y*.012+x*.03)*2);
      const v = wood ? 188+vein*22+random()*39 : 165+random()*84+12*Math.sin(x*.12+Math.cos(.09*y));
      data.set([v,v,v,255],i*4);
    }
    const map = new T.DataTexture(data,512,512);
    map.magFilter=T.LinearFilter;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.generateMipmaps=true;
    map.needsUpdate=true;
    return map;
  }
  const oak=grain(true), stone=grain(false);
  const paints: Record<string,T.MeshStandardMaterial> = {};
  for(const [name,mat] of finishes) {
    const map = name==="oak"?oak:stone;
    paints[name]=new T.MeshStandardMaterial({color:mat.color,map,roughness:.77,bumpMap:map,bumpScale:.012});
  }
  paints.oak.color.set(0xa76939);
  paints.stone.color.set(0xe2d8c9);
  paints.base.color.set(0xb0a698);
  paints.grass.color.set(0x575437);
  paints.frame.color.set(0x191a1b);
  paints.glass.setValues({transparent:true, opacity:.32,depthWrite:false,roughness:.12,color:0x496279});
  const dusk={value:0};
  // Sky and distant skyline reflected in the glazing, in world coordinates.
  paints.glass.onBeforeCompile=shader=>{
    shader.uniforms.dusk=dusk;
    shader.fragmentShader="uniform float dusk;\n"+shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 eye = normalize(vViewPosition);
      vec3 ray = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
      float f = pow(1.0 - abs(dot(normal,eye)), 3.0);
      float heading = atan(ray.z,ray.x);
      float horizon = 0.015 + 0.065 * sin(heading*13.) + .02 * sin(heading*61.)
                    + .009 * sin(heading*420.);
      float sky = smoothstep(horizon-.005,horizon+.005,ray.y);
      vec3 reflection = mix(vec3(.026,.04,.053),vec3(.46,.61,.74),sky);
      outgoingLight = mix(outgoingLight,reflection * mix(1.,.14,dusk),.83);
      diffuseColor.a = clamp(.32 + .46*f + .14*sky - .14*dusk,.15,.8);
      #include <opaque_fragment>
    `);
  };
  // Contact shading where the walls and glazing meet each slab.
  for(const m of [paints.stone,paints.plaster,paints.frame,paints.oak]) {
    m.onBeforeCompile=shader=>{
      shader.vertexShader="varying float level;\n"+shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\nlevel = (modelMatrix * vec4(position,1.)).y;");
      shader.fragmentShader="varying float level;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
        float dy = mod(level,3.2);
        float upright = 1. - abs(inverseTransformDirection(normal,viewMatrix).y);
        outgoingLight *= 1. - upright * (.34*exp(-dy*5.) + .49*exp(-abs(dy-2.91)*3.));
        #include <opaque_fragment>
      `);
    };
  }
  const keys = new Map(Array.from(finishes,([name,m])=>[m,name]));
  for (const obj of scene.children) {
    if (!(obj instanceof T.Mesh)) continue;
    const name=keys.get(obj.material);
    if (!name) continue;
    if (obj.geometry.type==="DodecahedronGeometry") { plain.push(obj); continue; }
    swaps.push([obj,obj.material,paints[name]]);
    obj.castShadow=name!=="glass";
    obj.receiveShadow=true;
  }
  scene.add(details);
  const cube = new T.BoxGeometry();
  const bulb = new T.MeshBasicMaterial({color:0xffdfa3});
  const led = new T.MeshBasicMaterial({color:0xffc675});
  function block(mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number) {
    const part=new T.Mesh(cube,mat);
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    part.castShadow=part.receiveShadow=mat!==bulb&&mat!==led;
    details.add(part);
    return part;
  }
  const lights:T.PointLight[]=[];
  function light(x:number,y:number,z:number,power:number,range:number,delay:number) {
    const lamp=new T.PointLight(0xffb363,0,range,1.65);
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
    for(let i=0;i<12;i++) block(sofa,1+i*.055,y+1.43,3.77,.05,2.84,.1+.07*(i%2));
    for(let i=0;i<3;i++) block(sofa,2.62+i*.98,y+.65,1.23,.93,.54,.24).rotation.x=-.2;
    block(sofa,3.5,y+.025,2.1,4.3,.04,2.8);
    block(frame,3.5,y+1.56,-.98,2.45,1.3,.08);
    block(timber,3.5,y+.44,-.68,3.6,.4,.62);
    for(let j=0;j<7;j++) block(timber,1.45+j*.12,y+1.5,-.94,.06,2.8,.12);
    for(const x of [2.12,5.08]) block(sofa,x,y+.36,1.44,.2,.62,1.06);
    block(frame,3.6,y+.36,2.65,1.88,.05,.65);
    block(sofa,3.94,y+.42,2.65,.39,.07,.31);
    block(frame,2.15,y+2.53,3.1,.018,.78,.018);
    block(bulb,2.15,y+2.07,3.1,.51,.2,.51);
    block(led,2.15,y+2.76,-.93,6.9,.036,.05);
    light(2.15,y+2.05,3.1,9,4.3,y?0:.14);
    light(4,y+2.3,.4,14,5,.18);
    light(-.94,y+.28,4.77,2.6,2.8,.36);
    for(const x of [-5,-2,1,4,5.7]) block(led,x,y+2.875,4.4,.095,.03,.095);
  }
  for(let i=0;i<12;i++) block(frame,-5.8+i*1.04,6.24,4.73,.008,.28,.012);
  for(let i=0;i<9;i++) block(frame,6.33,6.24,-4+i*1.05,.01,.28,.009);
  for(const y of [0,3.2]) {
    block(timber,.53,y+1.43,4.07,1.02,2.86,.12);
    block(frame,.85,y+1.32,4.17,.035,1.18,.06);
    for(let i=0;i<17;i++) block(timber,6.29,y+1.46,-2.28+i*.13,.13,2.9,.06);
  }
  for(let i=0;i<3;i++) block(led,1,-.345+i*.15,6.655-i*.4,5.15,.025,.025);
  light(1,.08,6.5,2,3.6,.53);
  light(-4.7,.27,5.42,6,4,.58);
  light(5.2,.22,5.38,5,3.2,.58);
  // Seeded foliage keeps the planting identical in the viewer and the hero.
  const leafGeometry=new T.OctahedronGeometry(1);
  const leafMat=new T.MeshLambertMaterial();
  const leaves=new T.InstancedMesh(leafGeometry,leafMat,6400);
  const tmp=new T.Object3D();
  const color=new T.Color();
  for(let i=0;i<6400;i++){
    const a=random()*Math.PI*2;
    if(i<4000){
      const r=Math.sqrt(random())*(1.45+.22*Math.sin(5*a));
      tmp.position.set(-4.85+r*Math.cos(a),2.94+(random()-.5)*(2.6-r)+.22*Math.cos(4*a),5.9+r*Math.sin(a)*.8);
      tmp.rotation.set(random()*3,a,random()*3);
      tmp.scale.set(.042,.06+random()*.12,.018);
    }else{
      const j=i%19, r=random()*.43;
      tmp.position.set((j<12?-7.05+j*.46:4.02+(j-12)*.46)+r*Math.cos(a),.015,6+r*Math.sin(a)+.24*Math.cos(j));
      tmp.rotation.set(0,-a,-r*2.6,"YXZ");
      tmp.scale.set(.018,.16+random()*.39,.012);
    }
    tmp.updateMatrix();
    leaves.setMatrixAt(i,tmp.matrix);
    leaves.setColorAt(i,color.setHSL(.17+random()*.055,.16+random()*.32,.18+random()*.32));
  }
  leaves.castShadow=leaves.receiveShadow=true;
  details.add(leaves);
  for(let i=0;i<9;i++){
    const limb=block(timber,-4.85+.4*Math.cos(i),2.03,5.9+.38*Math.sin(i),.055,1.75,.055);
    limb.rotation.set(.57*Math.sin(i),0,-.57*Math.cos(i));
  }
  sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:.1,far:55});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.018;
  sun.shadow.bias=-.00015;
  sun.shadow.radius=3;
  return {
    show(active:boolean) {
      details.visible=active;
      plain.forEach(o=>o.visible=!active);
      for(const [mesh,base,finish] of swaps){
        mesh.material=active?finish:base;
        mesh.children[0].visible=!active;
      }
      sun.position.set(-9,13,16);
      if(!active){
        sky.intensity=1.8;
        sun.intensity=2.1;
        sun.color.set(0xfff6e7);
      }
    },
    exposure(night:number,power:number,day:boolean){
      dusk.value=night;
      sky.intensity=1.42-1.14*night;
      sun.intensity=3.45-2.98*night;
      sun.color.set(0xfff1d9).lerp(color.set(0xaac8ff),night);
      const ramp=(delay:number)=>T.MathUtils.smoothstep(day?1-power:power,delay,delay+.38);
      const strength=(delay:number)=>day?1-ramp(delay):ramp(delay);
      for(const light of lights) light.intensity=light.userData.power*strength(light.userData.delay);
      bulb.color.set(0xa29782).lerp(color.set(0xffedc5),strength(0));
      led.color.set(0x51483f).lerp(color.set(0xffd99c),strength(.46));
    },
    dispose(){
      sun.shadow.dispose();
      leaves.dispose();
      for(const obj of [oak,stone,cube,bulb,led,leafGeometry,leafMat,...Object.values(paints)]) obj.dispose();
    },
  };
}
