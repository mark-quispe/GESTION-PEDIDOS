import * as T from "three";

// Tileable noise at several scales. A single greyscale field supplies colour and fine relief.
export function surfaceMap(wood:boolean) {
  let seed=817;
  const rand=()=>(seed=seed*16807%2147483647)/2147483647;
  const n=256, data=new Uint8ClampedArray(n*n*4);
  const grid=Float32Array.from({length:n*n},()=>rand()-.5);
  function noise(x:number,y:number,size:number){
    const u=Math.floor(x),v=Math.floor(y),mask=size-1;
    const a=u&mask,b=(u+1)&mask,c=(v&mask)*n,d=((v+1)&mask)*n;
    return (grid[a+c]*(1-x+u)+grid[b+c]*(x-u))*(1-y+v)
          +(grid[a+d]*(1-x+u)+grid[b+d]*(x-u))*(y-v);
  }
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){
    const i=y*n+x;
    const broad=noise(x/32,y/32,8),mid=noise(x/8,y/8,32),fine=noise(x/2,y/2,128);
    const cloud=broad*.52+mid*.29+fine*.14+grid[i]*.05;
    const fiber=x+noise(x/32,y/64,8)*5+mid*.39;
    const grain=noise(fiber,y/64,256)*57+noise(fiber/8,y/128,32)*54;
    const pore=grid[i]<-.48?-.32:0;
    const v=wood?207+grain+grid[i]*23:214+cloud*82+grid[i]*47+pore*183;
    data[i*4]=data[i*4+1]=data[i*4+2]=v;
    data[i*4+3]=255;
  }
  const map=new T.DataTexture(new Uint8Array(data.buffer),n,n);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

// Bake static solids by finish. Keep glass separate for camera-dependent depth sorting.
export function batchSolids(group:T.Group, parts:T.Mesh[], oak:T.Material) {
  const batches=new Map<T.Material,{positions:number[],normals:number[],uv:number[]}>();
  const p=new T.Vector3(), normal=new T.Vector3(), matrix=new T.Matrix3();
  for(const part of parts){
    const mat=part.material as T.Material;
    let batch=batches.get(mat);
    if(!batch){
      batch={positions:[],normals:[],uv:[]};
      batches.set(mat,batch);
    }
    part.updateMatrix();
    matrix.getNormalMatrix(part.matrix);
    const {attributes,index}=part.geometry;
    const phase=part.position.x*.731+part.position.z*.373;
    for(let j=0;j<(index?.count??attributes.position.count);j++){
      const i=index?index.getX(j):j;
      p.fromBufferAttribute(attributes.position,i).applyMatrix4(part.matrix);
      normal.fromBufferAttribute(attributes.normal,i).applyNormalMatrix(matrix);
      batch.positions.push(p.x,p.y,p.z);
      batch.normals.push(normal.x,normal.y,normal.z);
      const side=Math.abs(normal.x)>.7, flat=Math.abs(normal.y)>.7;
      batch.uv.push((side?p.z:p.x)/(mat===oak?.68:1.75)+phase,(flat?p.z:p.y)/(mat===oak?3.2:1.75));
    }
  }
  const geometries:T.BufferGeometry[]=[];
  for(const [mat,batch] of batches){
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(batch.positions,3));
    geo.setAttribute("normal",new T.Float32BufferAttribute(batch.normals,3));
    geo.setAttribute("uv",new T.Float32BufferAttribute(batch.uv,2));
    const mesh=new T.Mesh(geo,mat);
    mesh.castShadow=mesh.receiveShadow=!(mat instanceof T.MeshBasicMaterial);
    group.add(mesh);
    geometries.push(geo);
  }
  return ()=>geometries.forEach(geo=>geo.dispose());
}
