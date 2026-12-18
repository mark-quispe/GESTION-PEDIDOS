import * as T from "three";

// Coordinates in metres, shared by both views. Each plant family uses one draw.
export function plantGarden(group: T.Group) {
  let seed = 507;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tau = 2 * Math.PI;
  const wood = new T.MeshLambertMaterial({ color: 0x695543 });
  const green = new T.MeshLambertMaterial({ side: T.DoubleSide });
  const rocks = new T.MeshLambertMaterial();
  // Folded leaves with a midrib and tapered, arching tips.
  const blade = new T.BufferGeometry();
  blade.setAttribute("position", new T.Float32BufferAttribute([
    0,0,0, -1,.49,.16, 0,.54,.26, 1,.49,.16, 0,1,.84,
  ],3));
  blade.setIndex([0,2,1, 0,3,2, 1,2,4, 2,3,4]);
  blade.computeVertexNormals();
  function batch(geometry:T.BufferGeometry, mat:T.Material, capacity:number) {
    const mesh=new T.InstancedMesh(geometry,mat,capacity);
    mesh.count=0;
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
    return mesh;
  }
  const foliage=batch(blade,green,9600);
  const limbs=batch(new T.CylinderGeometry(.61,1,1,8),wood,200);
  const stones=batch(new T.DodecahedronGeometry(1,1),rocks,140);
  const tmp=new T.Object3D(), color=new T.Color();
  const up=new T.Vector3(0,1,0);
  function add(mesh:T.InstancedMesh,tint?:T.Color) {
    tmp.updateMatrix();
    if(tint) mesh.setColorAt(mesh.count,tint);
    mesh.setMatrixAt(mesh.count++,tmp.matrix);
  }
  function branch(a:T.Vector3,b:T.Vector3,r:number) {
    tmp.position.lerpVectors(a,b,.5);
    tmp.scale.set(r,a.distanceTo(b)+r*.45,r);
    tmp.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize());
    add(limbs);
  }
  const root=new T.Vector3(-4.85,-.16,5.9);
  const fork=new T.Vector3(-4.72,.98,5.88);
  branch(root,fork,.155);
  for(let i=0;i<7;i++){
    const angle=i*2.4;
    const elbow=fork.clone().add(new T.Vector3(.46*Math.cos(angle),.47+rand()*.78,.46*Math.sin(angle)));
    branch(fork,elbow,.043+(.008*i));
    for(let j=0;j<4;j++){
      const a=angle+rand()*1.65-.8, extent=j===0?.32:.58+rand()*.64;
      const tip=elbow.clone().add(new T.Vector3(extent*Math.cos(a),.34+rand()*.95+(j===0?.63:0),extent*Math.sin(a)*.77));
      branch(elbow,tip,.032);
      for(let k=0;k<4;k++){
        const end=tip.clone().add(new T.Vector3(rand()-.5,rand()*.53,rand()*.76-.38));
        branch(tip,end,.012);
        const hue=.18+rand()*.065;
        for(let n=0;n<52;n++){
          const t=rand()*tau, r=Math.sqrt(rand())*.44;
          tmp.position.set(end.x+r*Math.cos(t),end.y+(rand()-.5)*(.8-r),end.z+r*Math.sin(t));
          tmp.rotation.set(rand()*1.9-.2,t,rand()*2-1,"YXZ");
          tmp.scale.set(.028+rand()*.037,.09+rand()*.12,.083);
          add(foliage,color.setHSL(hue,.22+rand()*.24,.22+rand()*.23+(tmp.position.y-3)*.052));
        }
      }
    }
  }
  for(const [left,width] of [[-7.2,5.6],[3.7,3.4]]){
    for(let i=0;i<65;i++){
      const r=i<5?.18+rand()*.21:.035+rand()*.09;
      tmp.position.set(left+r+rand()*(width-2*r),-.12,5.6+rand()*.93);
      tmp.rotation.set(rand(),rand()*tau,rand());
      tmp.scale.set(r*1.23,r*.78,r);
      add(stones,color.setHSL(.09,.08+rand()*.12,.29+rand()*.32));
    }
    for(let i=0;i<26;i++){
      const x=left+.14+rand()*(width-.28), z=5.4+rand()*1.2;
      const height=.23+rand()**2*.69, hue=.14+rand()*.1;
      for(let j=0;j<68;j++){
        const angle=rand()*tau, spread=rand();
        tmp.position.set(x+Math.sin(angle)*spread*.18,-.14,z+Math.cos(angle)*spread*.18);
        tmp.rotation.set(.05+spread*.75,angle,0,"YXZ");
        tmp.scale.set(.012+rand()*.02,height*(1.14-spread*.47)*(.66+rand()*.57),height*.36);
        add(foliage,color.setHSL(hue,.23+rand()*.23,.23+rand()*.29));
      }
    }
  }
  return () => {
    for(const mesh of [limbs,foliage,stones]) { mesh.geometry.dispose(); mesh.dispose(); }
    for(const mat of [wood,green,rocks]) mat.dispose();
  };
}
