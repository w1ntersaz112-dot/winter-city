import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { snowfield, snowfall } from './snow.js';

/* ------------------------------------------------------------------ *
 *  Зимний городок: всё построено кодом, минимум вызовов отрисовки
 * ------------------------------------------------------------------ */

export const PALETTE = {
  roofSnow: 0xf2f7ff,

  metal: 0x2f3440,
};

const rnd = (a, b) => a + Math.random() * (b - a);
/* ------------------------- canvas textures ------------------------ */
function signTexture(text, hue = '#ffb45e', bg = '#241d2a') {
  const w = 512, h = 160;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,220,170,0.55)';
  g.lineWidth = 8;
  g.strokeRect(10, 10, w - 20, h - 20);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = hue;
  g.shadowBlur = 34;
  g.fillStyle = hue;
  let size = 96;
  do {
    g.font = `bold ${size}px Georgia, "Times New Roman", serif`;
    size -= 4;
  } while (g.measureText(text).width > w - 70 && size > 24);
  g.fillText(text, w / 2, h / 2 + 4);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function softDot() {
  const s = 64;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------------------- helpers ---------------------------- */
function pushBox(list, x, y, z, w, h, d, color, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y + h / 2, z);
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  list.push(g);
  return g;
}

function pushCylinder(list, x, y, z, rt, rb, h, color, seg = 8, rotY = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y + h / 2, z);
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  list.push(g);
  return g;
}

/* --------------------------- time of day -------------------------- */
export const TIME_PRESETS = {
  morning: {
    label: 'Утро', top: '#20386a', mid: '#7fa1c9', bottom: '#ffdcc4', sun: '#ffe6cb',
    sunI: 1.2, hemiSky: '#cfe2f7', hemiGround: '#6d7f92', hemiI: 1.45,
    fog: '#c9d9ec', fogD: 0.015, lamp: 0.22, win: 0.62, mount: '#71839f', snow: '#ffffff', stars: 0,
  },
  day: {
    label: 'День', top: '#1f6ab8', mid: '#79a8d8', bottom: '#d7eafb', sun: '#fff6e2',
    sunI: 1.9, hemiSky: '#e2f0ff', hemiGround: '#8593a3', hemiI: 1.75,
    fog: '#cfe0f0', fogD: 0.011, lamp: 0.08, win: 0.4, mount: '#7d93b4', snow: '#ffffff', stars: 0,
  },
  sunset: {
    label: 'Закат', top: '#22304f', mid: '#8a6b8d', bottom: '#f2a275', sun: '#ffc98a',
    sunI: 1.35, hemiSky: '#ffd2b4', hemiGround: '#6f6272', hemiI: 1.15,
    fog: '#c79b8e', fogD: 0.017, lamp: 0.7, win: 0.9, mount: '#4e4c6b', snow: '#f7e9de', stars: 0.15,
  },
  evening: {
    label: 'Вечер', top: '#141d3d', mid: '#3f5a86', bottom: '#f0a97e', sun: '#ffbe8c',
    sunI: 0.75, hemiSky: '#9fb9de', hemiGround: '#4a5464', hemiI: 1.48,
    fog: '#8ea6c6', fogD: 0.019, lamp: 1, win: 1.1, mount: '#43506c', snow: '#eef4ff', stars: 0.5,
  },
  night: {
    label: 'Ночь', top: '#05091a', mid: '#132344', bottom: '#2a3f66', sun: '#cfe0ff',
    sunI: 0.42, hemiSky: '#6d88b8', hemiGround: '#333c4c', hemiI: 1.1,
    fog: '#2b3a55', fogD: 0.022, lamp: 1.3, win: 1.25, mount: '#1b2740', snow: '#dbe7fb', stars: 1,
  },
};

/* ------------------------------ world ---------------------------- */
export function createWorld(scene) {
  const colliders = [];

  const glowSprites = [];
  const walls=[];
  const solid = [];      // merged static geometry
  const windows = [];    // window instances {matrix, warm}
  const lamps = [];      // lamp positions

  /* ---------------- sky ---------------- */
  const skyUniforms = {
    top: { value: new THREE.Color(0x17264a) },
    mid: { value: new THREE.Color(0x4f6c95) },
    bottom: { value: new THREE.Color(0xffc894) },
    sunColor: { value: new THREE.Color(0xffbe8c) },
    sunDir: { value: new THREE.Vector3(-0.55, 0.12, -0.82).normalize() },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vPos; void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vPos = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor;
        varying vec3 vPos;
        void main(){
          vec3 d = normalize(vPos-cameraPosition);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(bottom, mid, smoothstep(0.495, 0.55, h));
          col = mix(col, top, smoothstep(0.56, 0.86, h));
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * pow(sd, 8.0) * 0.35;
          col += sunColor * pow(sd, 220.0) * 1.6;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  scene.add(sky);

  scene.fog = new THREE.FogExp2(0x9fb3cc, 0.0165);

  const hemi = new THREE.HemisphereLight(0xa9c4e8, 0x5b6a7d, 1.35);
  scene.add(hemi);

  // два настоящих источника на ближайших фонарях: светят снег и героя
  const lampLightA = new THREE.PointLight(0xffb877, 0, 19, 2);
  const lampLightB = new THREE.PointLight(0xffb877, 0, 19, 2);
  scene.add(lampLightA, lampLightB);
  const moon = new THREE.DirectionalLight(0xffd9b0, 1.35);
  moon.position.set(-30, 26, -34);
  scene.add(moon,moon.target);
  const sunOffset=new THREE.Vector3(-17,32,-23);
  Object.assign(moon.shadow.camera,{left:-19,right:19,top:19,bottom:-19,near:1,far:86});
  moon.shadow.camera.updateProjectionMatrix();
  moon.shadow.normalBias=.023;
  moon.shadow.bias=-.00015;
  let quality,shadowTime=-Infinity;
  function setQuality(renderer,next){
    if(quality===next)return;
    quality=next;
    shadowTime=-Infinity;
    flakes.setBudget(next==='fluid' ? .72 : next==='low' ? .48 : 1);
    renderer.shadowMap.enabled=moon.castShadow=next!=='low';
    renderer.shadowMap.autoUpdate=false;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    const size=next==='high'?2048:1024;
    moon.shadow.map?.dispose();
    moon.shadow.map=null;
    moon.shadow.mapSize.set(size,size);
  }
  function draw(renderer,camera){
    const now=performance.now();
    const refresh=quality!=='fluid'||now-shadowTime>=1000/40-1;
    renderer.shadowMap.needsUpdate=moon.castShadow&&refresh;
    if(refresh)shadowTime=now;
    tracks.reflect(renderer,scene,camera,quality,curTime.lamp);
    renderer.render(scene,camera);
  }
  const fill = new THREE.DirectionalLight(0xadcbff, 0.7);
  fill.position.set(26, 12, 22);
  scene.add(fill);

  const gold = [], snow = PALETTE.roofSnow, wood = 0x513039, cream = 0xffe6bc;
  function barrier(x,z,w,d) {
    colliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
  }
  const signs = new Map();
  function halo(x,y,z,size) {
    glowSprites.push({x,y,z,size});
  }
  function bulb(x,y,z,r=.074) {
    pushCylinder(gold,x,y-r,z,r*.69,r,r*1.86,0xffc356,7);
  }
  // Facades are built in local space, with the entrance facing +Z.
  function house(x,z,angle,w,d,floors,color,label) {
    const local=[], h=floors*3.1+.44, front=d/2;
    const frame = floors===3 ? cream : wood;
    const box=(...args)=>pushBox(local,...args);
    const transform=new THREE.Matrix4().makeRotationY(angle).setPosition(x,0,z);
    const facade=pushBox(walls,0,0,0,w,h,d,color);
    facade.applyMatrix4(transform);
    box(0,0,0,w+.26,.46,d+.26,0x535363);
    for(let i=1;i<=floors;i++) box(0,i*3.1+.09,0,w+.26,.22,d+.26,frame);
    for(const s of [-1,1]) {
      for(const q of [-1,1]) box(s*(w/2-.14),.45,q*(front-.02),.39,h-.45,.26,frame);
      // A pitched roof with projecting bargeboards, snow and a triangular gable.
      const rise=w*.338, slope=Math.atan(.676), span=(w*.5+.71)/Math.cos(slope);
      for(const [dy,t,c] of [[0,.26,wood],[.24,.21,snow]]){
        const roof=new THREE.BoxGeometry(span,t,d+1.48);
        roof.rotateZ(-s*slope);
        roof.translate(s*(w*.25+.31),h+rise*.5+dy,0);
        const shade=new THREE.Color(c);
        roof.setAttribute('color',new THREE.Float32BufferAttribute(Array(24).fill(shade.toArray()).flat(),3));
        local.push(roof);
      }
    }
    const triangle=new THREE.Shape();
    triangle.moveTo(-w/2,0); triangle.lineTo(w/2,0); triangle.lineTo(0,w*.338+.2);
    const gable=new THREE.ExtrudeGeometry(triangle,{depth:d,bevelEnabled:false});
    gable.translate(0,h,-front);
    gable.setIndex(Array.from({length:gable.attributes.position.count},(_,i)=>i));
    gable.setAttribute('color',new THREE.Float32BufferAttribute(Array(gable.attributes.position.count).fill(new THREE.Color(color).toArray()).flat(),3));
    walls.push(gable.applyMatrix4(transform));
    box(w*.27,h,-1.7,.85,w*.3,.88,0x813e34);
    box(w*.27,h+w*.3,-1.7,1.08,.22,1.12,snow);
    box(0,.1,front+.05,1.72,2.38,.22,wood);
    box(0,.1,front+.18,1.31,2.18,.1,0x36505a);
    box(.47,1.04,front+.27,.12,.28,.14,0xffac41);
    box(0,0,front+.32,2.16,.14,.81,snow);
    function pane(u,y,v,rot,scale=1) {
      const matrix=new THREE.Matrix4().makeRotationY(rot).scale(new THREE.Vector3(scale,1,1)).setPosition(u,y,v);
      windows.push({m:matrix.premultiply(transform),warm:y<2||Math.random()<.72?rnd(.6,1.24):0});
      if(rot===0) box(u,y-.86,v,1.52*scale,.14,.42,snow);
    }
    pane(0,h+1.15,front+.07,0);
    for(let i=0;i<floors;i++){
      const y=1.54+i*3.1;
      for(const s of [-1,1]){
        pane(w*.296*s,y,front+.08,0,i?1.18:1.88);
        for(let j=-1;j<=1;j++){
          pane(w*.31*j,y,-front-.08,Math.PI);
          pane((w/2+.08)*s,y,d*.31*j,s*Math.PI/2);
        }
      }
      if(i) pane(0,y,front+.08,0);
    }
    if(floors===2){
      box(0,3.54,front+.45,w*.79,.19,1.14,wood);
      box(0,4.36,front+.94,w*.79,.12,.17,snow);
      for(let j=-10;j<=10;j++) box(j*w*.038,3.7,front+.94,.11,.68,.13,wood);
    }
    if(label){
      if(!signs.has(label))signs.set(label,new THREE.MeshBasicMaterial({map:signTexture(label)}));
      const sign=new THREE.Mesh(new THREE.PlaneGeometry(3.35,.93),signs.get(label));
      sign.position.set(0,2.97,front+.34);
      sign.applyMatrix4(transform);
      scene.add(sign);
      for(const s of [-1,1]) for(let j=-3;j<=3;j++){
        const u=s*w*.296+j*.41;
        box(u,2.42,front+.5,.412,.29,1,j%2?0xa02433:cream);
        box(u,2.71,front+.5,.412,.1,1,snow);
      }
    }
    for(const g of local) solid.push(g.applyMatrix4(transform));
    barrier(x,z,(angle?d:w)+.44,(angle?w:d)+.44);
  }
  const colors=[0xb44537,0x397b86,0xe29b55,0x587696,0x914454,0x458471];
  const shops=['КАФЕ','ПЕКАРНЯ','КНИГИ','ОТЕЛЬ','ПОЧТА','КИНО','ЦВЕТЫ','БИСТРО'];
  for(const s of [-1,1]){
    let i=s===1?3:0;
    for(const z of [108,94,80,66,38,24,10,-23,-37,-51,-65,-79,-93,-107,-121]){
      if(s===-1 && z===-65) continue;
      house(s*(13.9+i%3*.46),z,-s*Math.PI/2,10+i%3,10,2+(i%3===2),colors[i%6],i%3===1?'':shops[i%8]);
      i++;
    }
    for(const z of [52,-8]) for(const q of [-1,1]) {
      house(s*32,z+q*12,q===1?Math.PI:0,10,10,2,colors[i++%6],shops[i%8]);
    }
  }
  house(0,-137,0,13,12,3,0xa54435,'РАТУША');
  // Illuminated clock face above the square.
  pushCylinder(solid,0,-.17,0,1.56,1.56,.34,wood,32).rotateX(Math.PI/2).translate(0,11.38,-130.66);
  pushCylinder(gold,0,-.04,0,1.36,1.36,.08,cream,32).rotateX(Math.PI/2).translate(0,11.38,-130.46);
  for(let i=0;i<12;i++){
    pushBox(solid,0,1.06,0,.074,.21,.05,wood).rotateZ(i*Math.PI/6).translate(0,11.38,-130.39);
  }
  for(const [angle,length] of [[-.85,1.04],[1.13,.77]]){
    pushBox(solid,0,0,0,.11,length,.07,wood).rotateZ(angle).translate(0,11.38,-130.38);
  }
  const churchX=-14, churchZ=-65;
  house(churchX,churchZ,Math.PI/2,11,10,3,0xffcf95);
  pushCylinder(solid,churchX,12,churchZ,2.3,2.3,4,cream,8);
  pushCylinder(solid,churchX,16,churchZ,.1,3,7,0x23475b,8);
  bulb(churchX,23,churchZ,.34);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    pushCylinder(gold,churchX+2.18*Math.sin(a),13,churchZ+2.18*Math.cos(a),.38,.38,2.4,0xffcb74);
  }
  const bellPos=new THREE.Vector3(churchX,17,churchZ);

  for(let z=-132;z<=132;z+=16){
    for(const s of [-1,1]){
      const x=s*6.8;
      pushCylinder(solid,x,0,z,.08,.14,3.62,PALETTE.metal);
      pushCylinder(solid,x,0,z,.19,.28,.61,PALETTE.metal);
      for(const y of [.6,3.25,3.52]) pushCylinder(solid,x,y,z,.17,.17,.09,0xbd863b);
      pushCylinder(solid,x,3.52,z,.29,.16,.18,wood);
      pushCylinder(gold,x,3.7,z,.32,.24,.63,0xffdf98,6);
      for(const dx of [-.19,.19])for(const dz of [-.18,.18])pushCylinder(solid,x+dx,3.7,z+dz,.028,.028,.65,wood,5);
      pushCylinder(solid,x,4.32,z,.07,.45,.34,PALETTE.metal);
      pushCylinder(solid,x,4.43,z,.04,.39,.29,snow);
      halo(x,4,z,4.7);
      lamps.push({x,y:4,z});
      barrier(x,z,.44,.44);
    }
    if((z+4)%32===0||z===108){
      for(let j=-15;j<=15;j++){
        const x=j*.44,y=3.91+.016*x*x;
        bulb(x,y,z,j%3===0?.092:.056);
        const line=new THREE.BoxGeometry(.46,.032,.03);
        line.rotateZ(.05*x);
        line.translate(x,y+.09,z);
        line.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(72).fill(.04),3));
        solid.push(line);
      }
    }
  }
  // Snow-covered spruce with overlapping tiers.
  const forest = [];
  function fir(x,z,h,festive=false){
    if (!festive) {
      forest.push(new THREE.Matrix4().makeRotationY(x+z).scale(new THREE.Vector3(h,h,h)).setPosition(x,0,z));
      if(Math.abs(x)<53)barrier(x,z,.65,.65);
      return;
    }
    buildFir(solid,x,z,h,true);
    barrier(x,z,3.5,3.5);
  }
  function buildFir(parts,x,z,h,festive){
    pushCylinder(parts,x,0,z,.019*h,.034*h,h*.35,wood);
    for(let j=0;j<5;j++){
      const r=h*(.239-.03*j),y=h*(.13+.14*j);
      for (const [dy,radius,c] of [[0,r,0x154139],[.047,r*.925,snow]]){
        const tier=pushCylinder(parts,x,y+h*dy,z,h*.002,radius,h*.32,c,16,j);
        const pos=tier.attributes.position;
        // Scalloped edges on the lower branches and their snow cover.
        for(let v=0;v<pos.count;v++){
          const dx=pos.getX(v)-x,dz=pos.getZ(v)-z;
          if(Math.hypot(dx,dz)<.01*h)continue;
          const tip=Math.cos(8*(Math.atan2(dx,dz)-j))>0;
          const drop=tip ? .024*h : 0;
          pos.setXYZ(v,x+dx*(tip?1.06:.91),pos.getY(v)-drop,z+dz*(tip?1.06:.91));
        }
        tier.computeVertexNormals();
      }
      if(festive)for(let k=0;k<22;k++){
        const a=k*Math.PI/11+j;
        const u=x+r*Math.sin(a),v=z+r*Math.cos(a),e=y+.08+Math.sin(4*a)*.1;
        bulb(u,e,v,.085);
        if(k%3===0)halo(u,e,v,.82);
        if(k%2===0) pushCylinder(solid,u,e-.28,v,.117,.102,.23,k%4?0xd72121:0xf78512,9);
      }
    }
    if(festive){
      halo(x,h,z,3.2);
      for(let j=0;j<5;j++){
        const a=j*2*Math.PI/5;
        pushCylinder(gold,x,0,z,.025,.17,.51,0xffc342,5)
          .translate(-x,0,-z).rotateZ(a).translate(x,h+.22,z);
      }
      for(let j=0;j<8;j++){
        const u=x+Math.sin(j)*1.48,v=z+Math.cos(j)*1.48;
        pushBox(solid,u,0,v,.64,.56,.64,j%2?0xb42737:0x007375,j);
        pushBox(solid,u,0,v,.12,.58,.66,0xffc35e,j);
      }
    }

  }
  fir(2.85,98,8.4,true);
  fir(-3.1,50,7,true);
  fir(3,-9,8,true);
  for(const s of [-1,1]){
    for(let z=-128;z<137;z+=14) {
      if(Math.abs(z-52)>5&&Math.abs(z+8)>5) fir(s*7.58,z,rnd(3.3,5.9));
    }
    for(let i=0;i<94;i++){
      const x=rnd(23,78),z=rnd(-148,148);
      if(Math.abs(z-52)>18&&Math.abs(z+8)>18) fir(s*x,z,rnd(4,12));
    }
    for(let j=0;j<20;j++) fir(s*rnd(0,52),rnd(142,156),rnd(5,11));
    for(let z=-137;z<140;z+=2.6){
      if(Math.abs(z-52)<5||Math.abs(z+8)<5||Math.abs(z-108)<2||Math.abs(z+34)<3) continue;
      const bank=new THREE.SphereGeometry(1,18,10);
      const zOffset=z;
      const vertices=bank.attributes.position;
      for(let j=0;j<vertices.count;j++){
        const x=vertices.getX(j),z=vertices.getZ(j);
        vertices.setY(j,vertices.getY(j)*(.84+.17*Math.sin(z*7+zOffset)+.08*Math.sin(6*x-z*4)));
        vertices.setX(j,x+.16*Math.sin(z*4+zOffset));
      }
      bank.computeVertexNormals();
      bank.scale(rnd(.45,.87),rnd(.19,.46),rnd(1.45,2.5));
      bank.translate(s*rnd(4.3,4.9),-.07,z);
      bank.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(bank.attributes.position.count*3).fill(.98),3));
      solid.push(bank);
    }
  }
  for(const z of [78,30,6,-14,-89,118]){
    const x=z===78?5.86:-5.86,s=Math.sign(x);
    for(const dz of [-.83,.83]) pushBox(solid,x,0,z+dz,.61,.49,.11,PALETTE.metal);
    for(let i=0;i<3;i++){
      pushBox(solid,x+.2*(i-1),.47,z,.18,.09,2.23,0x93492e);
      pushBox(solid,x+s*.3,.56+i*.17,z,.1,.14,2.23,0xa35232);
    }
    pushBox(solid,x,.56,z,.63,.055,2.25,snow);
    pushBox(solid,x+s*.3,1.04,z,.15,.07,2.25,snow);
    barrier(x,z,.72,2.3);
  }

  // parked 1940s sedan
  {
    const cx = 5.6, cz = -37.6;
    pushBox(solid, cx, 0.35, cz, 1.75, 0.62, 4.1, 0x8e2533);
    pushBox(solid, cx, 0.97, cz - 0.2, 1.55, 0.62, 2.0, 0x2f3b47);
    pushBox(solid, cx, 1.59, cz - 0.2, 1.5, 0.08, 1.9, PALETTE.roofSnow);
    pushBox(solid, cx, 0.3, cz + 2.02, 1.5, 0.3, 0.14, 0x9aa7b6);
    for (const wx of [-0.8, 0.8]) for (const wz of [-1.35, 1.35]) {
      pushCylinder(solid, 0, -.11, 0, .35,.35,.22,0x151825,16).rotateZ(Math.PI/2).translate(cx+wx,.35,cz+wz);
      pushCylinder(solid,0,-.12,0,.2,.2,.24,0xab9d96,16).rotateZ(Math.PI/2).translate(cx+wx,.35,cz+wz);
    }
    colliders.push({ minX: cx - 1.1, maxX: cx + 1.1, minZ: cz - 2.2, maxZ: cz + 2.2 });
  }

  // Snow-covered woodland closes the vista at both ends of each lane.
  for(const s of [-1,1]) for(let i=0;i<64;i++){
    const z=-148+i*4.65;
    fir(s*rnd(56,64),z,rnd(7,15));
    if(i<20)fir(rnd(-53,53),rnd(-156,-148),rnd(6,13));
  }
  // Reuse a single mesh for the forest, batched by neighbourhood for culling.
  const pineParts=[];
  buildFir(pineParts,0,0,1,false);
  const pineGeo=mergeGeometries(pineParts);
  const pineMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
  const groves=new Map();
  for(const matrix of forest){
    const id=Math.floor(matrix.elements[12]/40)+','+Math.floor(matrix.elements[14]/50);
    if(!groves.has(id))groves.set(id,[]);
    groves.get(id).push(matrix);
  }
  for(const grove of groves.values()){
    const trees=new THREE.InstancedMesh(pineGeo,pineMat,grove.length);
    grove.forEach((m,i)=>trees.setMatrixAt(i,m));
    trees.castShadow=trees.receiveShadow=true;
    scene.add(trees);
  }
  const tracks=snowfield(scene,colliders,lamps);
  const lights=new THREE.MeshBasicMaterial({vertexColors:true});
  scene.add(new THREE.Mesh(mergeGeometries(gold),lights));
  gold.length=0;

  // One billboard batch for the lamplight and all three illuminated trees.
  const halos=new THREE.InstancedMesh(new THREE.PlaneGeometry(),new THREE.ShaderMaterial({
    uniforms:{clock:{value:0},power:{value:1}},
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform float clock;
      varying vec2 offset;
      varying float strength;
      void main(){
        vec4 mv=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
        mv.xy+=position.xy*instanceMatrix[0].x;
        offset=position.xy*2.;
        strength=(.42+.05*sin(clock*2.7+instanceMatrix[3].z))*(1.-smoothstep(27.,78.,-mv.z));
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform float power;
      varying vec2 offset;
      varying float strength;
      void main(){
        float glow=max(0.,1.-length(offset));
        gl_FragColor=vec4(1.,.37,.043,power*glow*strength);
        #include <colorspace_fragment>
      }`
  }),glowSprites.length);
  glowSprites.forEach(({x,y,z,size},i)=>{
    halos.setMatrixAt(i,new THREE.Matrix4().makeScale(size,size,size).setPosition(x,y,z));
  });
  scene.add(halos);
  glowSprites.length=0;

  // World-space masonry keeps mortar joints aligned across the gables.
  const masonry=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.93});
  masonry.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 wallPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n wallPoint=position;');
    shader.fragmentShader='varying vec3 wallPoint;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
        #include <color_fragment>
        vec2 brick=vec2((wallPoint.x+wallPoint.z)*2.65,wallPoint.y*6.8);
        brick.x+=.5*mod(floor(brick.y),2.);
        vec2 edge=abs(fract(brick)-.5);
        float mortar=smoothstep(.445,.49,edge.x)+smoothstep(.405,.5,edge.y);
        float variation=fract(sin(dot(floor(brick),vec2(12.37,7.13)))*4578.87);
        float detail=1.-smoothstep(8.,34.,distance(cameraPosition,wallPoint));
        diffuseColor.rgb*=1.+detail*(.19*(variation-.5)-.24*mortar);
        diffuseColor.rgb*=.65+.35*smoothstep(.12,1.26,wallPoint.y);
      `);
  };
  const buildings=new THREE.Mesh(mergeGeometries(walls),masonry);
  buildings.castShadow=buildings.receiveShadow=true;
  scene.add(buildings);
  walls.length=0;

  // Cull street sections behind the camera and outside the shadow frustum.
  const blocks=new Map();
  const townMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.88,metalness:.02});
  for(const geo of solid){
    const block=Math.floor(geo.attributes.position.getZ(0)/32);
    if(!blocks.has(block))blocks.set(block,[]);
    blocks.get(block).push(geo);
  }
  for(const list of blocks.values()){
    const town=new THREE.Mesh(mergeGeometries(list),townMaterial);
    town.castShadow=town.receiveShadow=true;
    scene.add(town);
  }
  blocks.clear();
  solid.length=0;

  /* ---------------- windows (single draw call) ---------------- */
  const winGeo = new THREE.PlaneGeometry(1.15, 1.5);
  const cv=document.createElement('canvas');
  cv.width=128; cv.height=160;
  const ctx=cv.getContext('2d');
  const gradient=ctx.createLinearGradient(0,0,0,160);
  gradient.addColorStop(0,'#ff9944');
  gradient.addColorStop(.42,'#fff8cd');
  gradient.addColorStop(1,'#ffaf5d');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,128,160);
  ctx.fillStyle='#452f36';
  ctx.fillRect(60,0,8,160);
  ctx.fillRect(0,48,128,7);
  ctx.fillRect(0,130,128,4);
  const winMat = new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(cv)});
  // окна меняют яркость вместе со временем суток
  winMat.userData.baseColor = new THREE.Color(1, 0.95, 0.88);
  const winInst = new THREE.InstancedMesh(winGeo, winMat, windows.length);
  const frameGeo = new THREE.PlaneGeometry(1.27, 1.62);
  const frameInst = new THREE.InstancedMesh(
    frameGeo,
    new THREE.MeshStandardMaterial({ color: 0x252a36, roughness: 0.85 }),
    windows.length
  );
  const col = new THREE.Color();
  const toWall = new THREE.Matrix4().makeTranslation(0, 0, -0.02);
  windows.forEach((w, idx) => {
    winInst.setMatrixAt(idx, w.m);
    frameInst.setMatrixAt(idx, new THREE.Matrix4().multiplyMatrices(w.m, toWall));
    if (w.warm > 0) {
      col.setRGB(1.18 * w.warm, 0.59 * w.warm, 0.22 * w.warm);
    } else {
      col.setRGB(0.042, 0.096, 0.21);
    }
    winInst.setColorAt(idx, col);
  });
  winInst.instanceMatrix.needsUpdate = true;
  if (winInst.instanceColor) winInst.instanceColor.needsUpdate = true;
  frameInst.instanceMatrix.needsUpdate = true;
  scene.add(frameInst, winInst);

  /* ---------------- distant mountains ---------------- */
  const mountMat = new THREE.MeshBasicMaterial({ color: 0x3d4f6d, fog: false });
  mountMat.onBeforeCompile=shader=>{
    shader.vertexShader='varying float altitude;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n altitude=(modelMatrix*vec4(position,1.)).y;');
    shader.fragmentShader='varying float altitude;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb*=.81+.85*smoothstep(37.,85.,altitude);');
  };
  const ridges=[];
  for (let m = 0; m < 30; m++) {
    const ang = (m / 30) * Math.PI * 2 + rnd(-0.07, 0.07);
    const rad = rnd(238, 294);
    const h = rnd(58, 122);
    const baseR = rnd(95, 160);
    const ridge=new THREE.ConeGeometry(baseR,h,9,6);
    const vertices=ridge.attributes.position;
    for(let i=0;i<vertices.count;i++){
      const x=vertices.getX(i),z=vertices.getZ(i),y=vertices.getY(i);
      if(y>-h*.45)vertices.setY(i,y+Math.sin(.085*x+.148*z)*8+Math.cos(.36*z-.135*x)*5);
    }
    const peak = new THREE.Mesh(ridge, mountMat);
    peak.position.set(Math.cos(ang) * rad, h / 2 - 16, Math.sin(ang) * rad);
    peak.rotation.y = rnd(0, 3);
    peak.scale.z = rnd(0.7, 1.3);
    peak.updateMatrix();
    ridges.push(ridge.applyMatrix4(peak.matrix));
  }
  const mounts=new THREE.Mesh(mergeGeometries(ridges),mountMat);
  scene.add(mounts);

  /* ---------------- snowfall ---------------- */
  const flakes=snowfall(scene);
  /* ---------------- stars (visible at night) ---------------- */
  const starCount = 700;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = Math.random() * 0.9 + 0.06;
    const r = 280;
    starPos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    starPos[i * 3 + 1] = Math.sin(e) * r;
    starPos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xdfe9ff, size: 1.6, sizeAttenuation: true, transparent: true,
    opacity: 0, depthWrite: false, fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);
  /* ---------------- lantern goals ---------------- */
  const lanternSpots = [
    { x: -5.8, z: 108.0, title: 'У витрины', text: 'В окне кафе горит лампа. Кто-то оставил свет для тех, кто ещё идёт домой.' },
    { x: 5.6, z: 76.0, title: 'На скамейке', text: 'На скамейке лежит шарф. Тёплый. Кто-то вернётся за ним — а пока пусть будет здесь.' },
    { x: -5.7, z: 44.0, title: 'У перекрёстка', text: 'Снег идёт с самого утра. Город будто стал тише и мягче, чем был вчера.' },
    { x: 5.6, z: -34.0, title: 'Возле машины', text: 'Старая машина замёрзла и спит под снегом. Ей уже никуда не нужно спешить.' },
    { x: 2.0, z: -66.0, title: 'У церкви', text: 'Колокол звенит редко. Но когда звенит — слышно весь город.' },
    { x: -2.4, z: -118.0, title: 'На краю', text: 'Дальше только холмы и снег. Вы дошли почти до края карты — и это тоже хорошо.' },
  ];

  const lanterns = lanternSpots.map((spot, idx) => {
    const group = new THREE.Group();
    group.position.set(spot.x, 0, spot.z);
    group.scale.setScalar(1.28);
    barrier(spot.x,spot.z,.32,.32);

    const iron = new THREE.MeshStandardMaterial({ color: 0x2b2a2e, roughness: 0.85, metalness: 0.15 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 1.05, 7), iron);
    post.position.y = 0.52;
    group.add(post);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.07, 8), iron);
    base.position.y = 0.035;
    group.add(base);

    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0x3a3026, emissive: 0xffb469, emissiveIntensity: 0.12,
      roughness: 0.55, metalness: 0.2,
    });
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.34, 0.255), lanternMat);
    glass.position.y = 1.24;
    group.add(glass);
    const cage = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.29, 0.38, 0.29)),
      new THREE.LineBasicMaterial({ color: 0x2b2a2e })
    );
    cage.position.y = 1.24;
    group.add(cage);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.3), iron);
    plate.position.y = 1.06;
    group.add(plate);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 4), iron);
    cap.position.y = 1.49;
    cap.rotation.y = Math.PI / 4;
    group.add(cap);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot(), color: 0xffc078, transparent: true, opacity: 0.15,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.setScalar(1.4);
    glow.position.y = 1.24;
    group.add(glow);

    // floating spark so the unlit lantern is easy to spot in the snow
    const mark = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDot(), color: 0xffd9a0, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    mark.scale.setScalar(.85);
    mark.position.y = 2.0;
    group.add(mark);

    group.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    scene.add(group);
    return { ...spot, idx, group, mat: lanternMat, glow, mark, active: false, radius: 3.2 };
  });

  /* ---------------- time of day state ---------------- */
  const START_TIME = 'evening';
  const curTime = {
    top: new THREE.Color(TIME_PRESETS[START_TIME].top),
    mid: new THREE.Color(TIME_PRESETS[START_TIME].mid),
    bottom: new THREE.Color(TIME_PRESETS[START_TIME].bottom),
    sun: new THREE.Color(TIME_PRESETS[START_TIME].sun),
    hemiSky: new THREE.Color(TIME_PRESETS[START_TIME].hemiSky),
    hemiGround: new THREE.Color(TIME_PRESETS[START_TIME].hemiGround),
    fog: new THREE.Color(TIME_PRESETS[START_TIME].fog),
    mount: new THREE.Color(TIME_PRESETS[START_TIME].mount),
    snow: new THREE.Color(TIME_PRESETS[START_TIME].snow),
    sunI: TIME_PRESETS[START_TIME].sunI,
    hemiI: TIME_PRESETS[START_TIME].hemiI,
    fogD: TIME_PRESETS[START_TIME].fogD,
    lamp: TIME_PRESETS[START_TIME].lamp,
    win: TIME_PRESETS[START_TIME].win,
    stars: TIME_PRESETS[START_TIME].stars,
  };
  let timeTarget = TIME_PRESETS[START_TIME];
  let timeName = START_TIME;

  const _tc = new THREE.Color();

  function applyTime() {
    skyUniforms.top.value.copy(curTime.top);
    skyUniforms.mid.value.copy(curTime.mid);
    skyUniforms.bottom.value.copy(curTime.bottom);
    skyUniforms.sunColor.value.copy(curTime.sun);
    scene.fog.color.copy(curTime.fog);
    scene.fog.density = curTime.fogD;
    hemi.color.copy(curTime.hemiSky);
    hemi.groundColor.copy(curTime.hemiGround);
    hemi.intensity = curTime.hemiI;
    moon.color.copy(curTime.sun);
    moon.intensity = curTime.sunI*1.38;
    winMat.color.copy(winMat.userData.baseColor).multiplyScalar(curTime.win);
    mountMat.color.copy(curTime.mount).lerp(curTime.fog,.16);
    flakes.color.copy(curTime.snow);
    lights.color.setScalar(.54+curTime.lamp);
    starMat.opacity = curTime.stars * 0.9;
  }

  function setTime(name, instant = false) {
    const p = TIME_PRESETS[name];
    if (!p) return;
    timeTarget = p;
    timeName = name;
    if (!instant) return;
    curTime.top.set(p.top); curTime.mid.set(p.mid); curTime.bottom.set(p.bottom);
    curTime.sun.set(p.sun); curTime.hemiSky.set(p.hemiSky); curTime.hemiGround.set(p.hemiGround);
    curTime.fog.set(p.fog); curTime.mount.set(p.mount); curTime.snow.set(p.snow);
    curTime.sunI = p.sunI; curTime.hemiI = p.hemiI; curTime.fogD = p.fogD;
    curTime.lamp = p.lamp; curTime.win = p.win; curTime.stars = p.stars;
    applyTime();
  }

  function lerpTime(dt) {
    const k = 1 - Math.exp(-dt * 1.7);
    curTime.top.lerp(_tc.set(timeTarget.top), k);
    curTime.mid.lerp(_tc.set(timeTarget.mid), k);
    curTime.bottom.lerp(_tc.set(timeTarget.bottom), k);
    curTime.sun.lerp(_tc.set(timeTarget.sun), k);
    curTime.hemiSky.lerp(_tc.set(timeTarget.hemiSky), k);
    curTime.hemiGround.lerp(_tc.set(timeTarget.hemiGround), k);
    curTime.fog.lerp(_tc.set(timeTarget.fog), k);
    curTime.mount.lerp(_tc.set(timeTarget.mount), k);
    curTime.snow.lerp(_tc.set(timeTarget.snow), k);
    curTime.sunI += (timeTarget.sunI - curTime.sunI) * k;
    curTime.hemiI += (timeTarget.hemiI - curTime.hemiI) * k;
    curTime.fogD += (timeTarget.fogD - curTime.fogD) * k;
    curTime.lamp += (timeTarget.lamp - curTime.lamp) * k;
    curTime.win += (timeTarget.win - curTime.win) * k;
    curTime.stars += (timeTarget.stars - curTime.stars) * k;
    applyTime();
  }

  applyTime();

  const lightRotation=new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(sunOffset,new THREE.Vector3(),moon.up));
  const lightInverse=lightRotation.clone().invert();
  function update(dt, t, camera, player) {
    // Snap the light in its own coordinate system to avoid shimmering edges.
    const spacing=38/moon.shadow.mapSize.x;
    const center=moon.target.position.copy(player).applyQuaternion(lightInverse);
    center.x=Math.round(center.x/spacing)*spacing;
    center.y=Math.round(center.y/spacing)*spacing;
    center.applyQuaternion(lightRotation);
    moon.position.copy(center).add(sunOffset);
    tracks.update(dt);
    flakes.update(dt);
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
    mounts.position.copy(camera.position);

    // lantern pulse
    for (const l of lanterns) {
      if (l.active) {
        l.glow.material.opacity = 0.55 + Math.sin(t * 2.2 + l.idx) * 0.08;
        l.group.position.y = Math.sin(t * 0.9 + l.idx) * 0.01;
      } else {
        l.glow.material.opacity = 0.12 + Math.sin(t * 1.4 + l.idx) * 0.05;
        l.mark.material.opacity = 0.5 + Math.sin(t * 2.4 + l.idx) * 0.25;
        l.mark.position.y = 2.0 + Math.sin(t * 1.2 + l.idx) * 0.07;
      }
    }

    // lamp flicker, brighter after sunset
    // ближайшие два фонаря получают настоящий свет (без аллокаций)
    let bestA = null, bestB = null, dA = 1e9, dB = 1e9;
    for (const l of lamps) {
      const d = (l.x - player.x) ** 2 + (l.z - player.z) ** 2;
      if (d < dA) { dB = dA; bestB = bestA; dA = d; bestA = l; }
      else if (d < dB) { dB = d; bestB = l; }
    }
    const lampPower = Math.min(1.5, curTime.lamp) * 38;
    if (bestA) {
      lampLightA.position.set(bestA.x, bestA.y - 0.2, bestA.z);
      lampLightA.intensity = lampPower * (1-THREE.MathUtils.smoothstep(dA,58,161));
    }
    if (bestB) {
      lampLightB.position.set(bestB.x, bestB.y - 0.2, bestB.z);
      lampLightB.intensity = lampPower * (1-THREE.MathUtils.smoothstep(dB,58,161));
    }

    halos.material.uniforms.clock.value=t;
    halos.material.uniforms.power.value=THREE.MathUtils.clamp(curTime.lamp,.4,1);
    lerpTime(dt);
  }

  function activate(lantern) {
    lantern.active = true;
    lantern.mat.emissiveIntensity = 2.6;
    lantern.glow.scale.setScalar(3.6);
    lantern.mark.visible = false;
  }

  function resolveCollisions(p, radius = 0.34) {
    for (const c of colliders) {
      if (p.x > c.minX - radius && p.x < c.maxX + radius && p.z > c.minZ - radius && p.z < c.maxZ + radius) {
        const dLeft = p.x - (c.minX - radius);
        const dRight = (c.maxX + radius) - p.x;
        const dBack = p.z - (c.minZ - radius);
        const dFront = (c.maxZ + radius) - p.z;
        const min = Math.min(dLeft, dRight, dBack, dFront);
        if (min === dLeft) p.x = c.minX - radius;
        else if (min === dRight) p.x = c.maxX + radius;
        else if (min === dBack) p.z = c.minZ - radius;
        else p.z = c.maxZ + radius;
      }
    }
    p.x = Math.max(-52, Math.min(52, p.x));
    p.z = Math.max(-142, Math.min(140, p.z));
  }

  function highestLampNear(p) {
    let best = null, bestD = 1e9;
    for (const l of lamps) {
      const d = (l.x - p.x) ** 2 + (l.z - p.z) ** 2;
      if (d < bestD) { bestD = d; best = l; }
    }
    return { lamp: best, dist: Math.sqrt(bestD) };
  }

  return {
    colliders, lanterns, lamps, bellPos, skyUniforms,
    update, activate, resolveCollisions, highestLampNear,

    setTime,
    getTime: () => timeName,
    tracks, setSnow:flakes.density, setQuality, draw,
  };
}
