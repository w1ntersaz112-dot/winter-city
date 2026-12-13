import * as T from 'three';
import { makeIce } from './ice.js';

export function snowfield(scene,colliders,lamps) {
  // Paint packed paths, ambient occlusion and light pools in map coordinates.
  const cv=document.createElement('canvas');
  cv.width=1280; cv.height=3200;
  const g=cv.getContext('2d');
  g.translate(640,1600);
  g.scale(10,10);
  g.fillStyle='#f0f7ff';
  g.fillRect(-64,-160,128,320);
  function patch(x,z,w,h,color) {
    g.save();
    g.translate(x,z);
    g.scale(w,h);
    const grad=g.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,color);
    grad.addColorStop(1,'transparent');
    g.fillStyle=grad;
    g.fillRect(-1,-1,2,2);
    g.restore();
  }
  function path(length) {
    for(let i=-length;i<length;i+=.34){
      const offset=.32*Math.sin(i*.22)+.12*Math.cos(i*.51);
      patch(offset,i+Math.random()*.32,4.6+Math.random(),2.4,'#9bbce02e');
      for(const s of [-1,1]) patch(offset+s*1.35,i,.38+Math.random()*.38,1.3,'#8aaad52f');
    }
  }
  path(154);
  for(const z of [-8,52]){
    g.save(); g.translate(0,z); g.rotate(Math.PI/2); path(60); g.restore();
  }
  for(const b of colliders) {
    const w=b.maxX-b.minX,h=b.maxZ-b.minZ;
    if(w>8 && h>8 && Math.abs(b.minX+b.maxX)<34) {
      const facade=b.minX>0?b.minX:b.maxX;
      for(const s of [-1,1])patch(facade,(b.maxZ+b.minZ)/2+s*h*.29,4.7,2.4,'#ffb15699');
    }
    patch((b.maxX+b.minX)/2,(b.maxZ+b.minZ)/2,w*.8+1.1,h*.81+1.1,'#213d65ed');
  }
  for(const {x,z} of lamps) patch(x,z,4,4,'#ffb964a8');
  for(let i=0;i<4500;i++) patch(Math.random()*128-64,Math.random()*320-160,Math.random()*4+.1,Math.random()+.1,'#839fd21a');
  // Fine ice grains over a softer, wind-sculpted base.
  const surface=g.getImageData(0,0,cv.width,cv.height);
  const bytes=surface.data;
  for(let i=0;i<bytes.length;i+=4){
    const grain=(Math.random()-.5)*16;
    bytes[i]+=grain; bytes[i+1]+=grain; bytes[i+2]+=grain;
  }
  g.putImageData(surface,0,0);
  const map=new T.CanvasTexture(cv);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const pixels=new Uint8Array(256*256);
  for(let i=0;i<pixels.length;i++) pixels[i]=Math.random()*255;
  const bump=new T.DataTexture(pixels,256,256,T.RedFormat);
  bump.wrapS=bump.wrapT=T.RepeatWrapping;
  bump.repeat.set(28,70);
  bump.magFilter=T.LinearFilter;
  bump.minFilter=T.LinearMipMapLinearFilter;
  bump.generateMipmaps=true;
  bump.needsUpdate=true;
  const ground=new T.Mesh(new T.PlaneGeometry(128,320),new T.MeshStandardMaterial({
    map,bumpMap:bump,bumpScale:.13,roughness:.89
  }));
  ground.rotation.x=-Math.PI/2;
  ground.receiveShadow=true;
  scene.add(ground);
  const outer=new T.Mesh(new T.PlaneGeometry(600,600),new T.MeshStandardMaterial({color:0xe6efff}));
  outer.rotation.x=-Math.PI/2;
  outer.position.y=-.09;
  scene.add(outer);

  const prints=new T.InstancedMesh(new T.CircleGeometry(1,12),new T.MeshBasicMaterial({
    color:0x344c73,transparent:true,opacity:.32,depthWrite:false
  }),96);
  prints.frustumCulled=false;
  prints.count=0;
  scene.add(prints);
  // Local bursts of powder kicked up by the heels.
  const particles=new T.BufferGeometry();
  const positions=new T.BufferAttribute(new Float32Array(144*3),3);
  const velocity=new Float32Array(144*3);
  const life=new Float32Array(144);
  particles.setAttribute('position',positions);
  const puff=document.createElement('canvas');
  puff.width=puff.height=32;
  const brush=puff.getContext('2d');
  const fade=brush.createRadialGradient(16,16,0,16,16,16);
  fade.addColorStop(0,'white');
  fade.addColorStop(1,'transparent');
  brush.fillStyle=fade;
  brush.fillRect(0,0,32,32);
  const spray=new T.Points(particles,new T.PointsMaterial({
    map:new T.CanvasTexture(puff),size:.095,transparent:true,opacity:.62,color:0xe9f7ff,depthWrite:false
  }));
  spray.frustumCulled=false;
  scene.add(spray);
  for(let i=0;i<life.length;i++)positions.setY(i,-2);
  let index=0, cursor=0;
  const reflect=makeIce(ground,[ground,outer,prints,spray],bump);
  const stamp=new T.Object3D();
  return {
    reflect,
    update(dt){
      let visible=false;
      for(let i=0;i<life.length;i++){
        if(life[i]<=0)continue;
        life[i]-=dt;
        const k=i*3;
        velocity[k+1]-=dt*3.4;
        for(let j=0;j<3;j++)positions.array[k+j]+=velocity[k+j]*dt;
        if(life[i]<=0||positions.array[k+1]<0){
          life[i]=0; positions.array[k+1]=-2;
        }else visible=true;
      }
      particles.setDrawRange(0,visible?life.length:0);
      if(visible)positions.needsUpdate=true;
    },
    reset(){ prints.count=index=0; life.fill(0); positions.array.fill(-2); },
    step(pos,yaw,side){
      stamp.rotation.set(-Math.PI/2,yaw,0,'YXZ');
      for(const [offset,length] of [[.28,.102],[.12,.049]]) {
        stamp.position.set(pos.x+Math.sin(yaw)*offset+side*.116*Math.cos(yaw),.009,
          pos.z+Math.cos(yaw)*offset-side*.116*Math.sin(yaw));
        stamp.scale.set(.088,length,1);
        stamp.updateMatrix();
        prints.setMatrixAt(index,stamp.matrix);
        index=(index+1)%96;
        prints.count=Math.min(96,prints.count+1);
      }
      prints.instanceMatrix.needsUpdate=true;
      for(let j=0;j<24;j++){
        const i=cursor++%life.length;
        life[i]=.45;
        positions.setXYZ(i,stamp.position.x+Math.random()*.15-.075,.017,stamp.position.z+Math.random()*.15-.075);
        velocity[i*3]=Math.random()-.5-Math.sin(yaw)*.52;
        velocity[i*3+1]=Math.random()*.7+.15;
        velocity[i*3+2]=Math.random()-.5-Math.cos(yaw)*.52;
      }
    }
  };
}

export function snowfall(scene) {
  const count=13500;
  const geo=new T.BufferGeometry();
  const data=new Float32Array(count*3);
  for(let i=0;i<data.length;i++) data[i]=Math.random();
  geo.setAttribute('position',new T.BufferAttribute(data,3));
  const uniforms={time:{value:0},tint:{value:new T.Color()},height:{value:720}};
  const flakes=new T.Points(geo,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time,height;
      varying float opacity,spin,blur,warmth;
      void main(){
        float seed=position.x*183.0;
        float speed=.39+.87*fract(seed);
        spin=seed+time*(.5+fract(seed*6.));
        vec3 p=position*vec3(42.,15.,42.);
        p.y=mod(p.y-time*speed,15.);
        p.x+=sin(time*.84+seed)*.57-time*.29;
        p.z+=cos(time*.57+seed)*.41;
        p.x+=sin(time*.42+p.z*.29+p.y*.26)*.96;
        p.z+=cos(time*.57+p.x*.18+p.y*.37)*.62;
        p.xz=mod(p.xz-cameraPosition.xz+21.,42.)-21.;
        float edge=length(p.xz);
        p.xz+=cameraPosition.xz;
        vec4 mv=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        float size=fract(seed*7.);
        blur=1.-smoothstep(.72,2.4,-mv.z);
        vec3 lamp=vec3(abs(p.x)-6.8,p.y-4.,mod(p.z+12.,16.)-8.);
        warmth=1.-smoothstep(.2,4.8,length(lamp));
        gl_PointSize=clamp(height*(.022+.055*size*size)/max(.1,-mv.z),1.3,17.+19.*blur);
        opacity=(1.-smoothstep(13.,21.,edge))*smoothstep(.35,2.,-mv.z)*smoothstep(0.,.42,p.y);
      }`,
    fragmentShader:`
      uniform vec3 tint;
      varying float opacity,spin,blur,warmth;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        float d=length(uv);
        float petal=pow(abs(cos(3.*(atan(uv.y,uv.x+.00001)+spin))),5.);
        float core=1.-smoothstep(.065,.30+.19*petal,d);
        float soft=1.-smoothstep(.04,.5,d);
        float alpha=mix(core,soft,.38+.62*blur)*(1.-.75*blur);
        gl_FragColor=vec4(mix(tint,vec3(1.,.75,.39),warmth),opacity*alpha*(.8+.16*sin(spin)));
        #include <colorspace_fragment>
      }`
  }));
  flakes.frustumCulled=false;
  scene.add(flakes);
  let budget=1,density=65;
  const refresh=()=>geo.setDrawRange(0,Math.round(density*count*budget/100));
  return {
    color:uniforms.tint.value,
    setBudget(value){budget=value;refresh();},
    density(value){density=value;refresh();},
    update(dt){ uniforms.time.value+=dt; uniforms.height.value=document.getElementById('c').height; }
  };
}
