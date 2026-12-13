import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Cross sections are specified in metres in the neutral pose. Every pair of
// adjacent rings can be weighted differently for a continuous bend at joints.
function loft(rows,segments=24) {
  const pos=[],uv=[],indices=[];
  rows.forEach(([y,x,z,rx,rz],j)=>{
    for(let i=0;i<segments;i++){
      const a=i/segments*Math.PI*2;
      pos.push(x+rx*Math.sin(a),y,z+rz*Math.cos(a));
      uv.push(i/segments,y);
      if(!j)continue;
      const p=j*segments+i,q=j*segments+(i+1)%segments;
      indices.push(p-segments,q-segments,q,q,p,p-segments);
    }
  });
  const g=new T.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();
  return g;
}

function tint(g,rgb){
  const c=new T.Color(rgb),colors=[];
  for(let i=0;i<g.attributes.position.count;i++)colors.push(c.r,c.g,c.b);
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return g;
}

function attach(parent,geometry,mat,name) {
  const mesh=new T.Mesh(geometry,mat);
  mesh.name=name;
  parent.attach(mesh);
  return mesh;
}

export function fitRig(model,cloth){
  const bone=name=>model.getObjectByName(name);
  // Retain the articulated fingers and the animation rig. Move the upper
  // arm pivots out to the shoulders and rebalance arm and hand lengths.
  const hands=bone('Suit_Body_4');
  const removed=[];
  model.traverse(o=>{if(o.isMesh && o!==hands)removed.push(o);});
  for(const item of removed)item.removeFromParent();
  hands.material=new T.MeshStandardMaterial({color:0x362622,roughness:.48});
  const {skinIndex}=hands.geometry.attributes;
  for(let i=0;i<skinIndex.count;i++)for(let j=0;j<4;j++){
    const name=hands.skeleton.bones[skinIndex.getComponent(i,j)]?.name;
    if(name?.startsWith('LowerArm')){
      skinIndex.setComponent(i,j,hands.skeleton.bones.indexOf(bone('Wrist'+name.slice(-1))));
    }
  }
  for(const side of ['L','R']){
    const arm=bone('UpperArm'+side);
    const pivot=arm.getWorldPosition(new T.Vector3());
    pivot.set(side==='L' ? .185 : -.185,1.416,.05);
    arm.position.copy(arm.parent.worldToLocal(pivot));
    const elbow=bone('LowerArm'+side),wrist=bone('Wrist'+side);
    const outside=side==='L'?1:-1;
    elbow.position.copy(arm.worldToLocal(new T.Vector3(outside*.246,1.135,.011)));
    wrist.position.multiplyScalar(1.095);
    wrist.scale.multiplyScalar(.76);
  }
  model.updateMatrixWorld(true);
  const names=['UpperArm','LowerArm','Wrist','UpperLeg','LowerLeg','Foot'];
  const joints=['L','R'].flatMap(s=>names.map(name=>bone(name+s)));
  const skeleton=new T.Skeleton(joints);
  const wool=[],leather=[];
  const smooth=T.MathUtils.smoothstep;
  function garment(list,rows,color,base,weight){
    const g=tint(loft(rows),color);
    const ids=[],mix=[];
    for(let i=0;i<g.attributes.position.count;i++){
      const y=g.attributes.position.getY(i);
      const w=weight(y);
      ids.push(base,base+1,base+2,0);
      mix.push(Math.max(0,1-w),1-Math.abs(1-w),Math.max(0,w-1),0);
    }
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4));
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(mix,4));
    list.push(g);
  }
  for(const s of [-1,1]){
    const first=s>0?0:6;
    const [upper,elbow,wrist,hip,knee,foot]=joints.slice(first,first+6)
      .map(j=>j.getWorldPosition(new T.Vector3()));
    function section(y,rx,rz,top,mid,bottom){
      const a=y>mid.y?mid:bottom,b=y>mid.y?top:mid;
      const t=T.MathUtils.clamp((y-a.y)/(b.y-a.y),0,1);
      return [y,T.MathUtils.lerp(a.x,b.x,t),T.MathUtils.lerp(a.z,b.z,t),rx,rz];
    }
    const sleeve=(profile,color)=>garment(wool,profile.map(([y,w,d])=>
      section(y,w,d,upper,elbow,wrist)),color,first,
      y=>1-smooth(y,elbow.y-.07,elbow.y+.07)+.25*(1-smooth(y,wrist.y,wrist.y+.035)));
    const cuff=wrist.y;
    sleeve([[cuff-.023,.047,.061],[cuff-.016,.054,.068],[cuff+.055,.055,.07],
      [1.035,.059,.073],[1.098,.06,.073],[1.115,.061,.071],[1.13,.058,.068],
      [1.151,.064,.076],[1.21,.068,.079],[1.32,.078,.093],[1.395,.082,.097],
      [1.423,.078,.091],[1.446,.066,.081],[1.461,.046,.065],[1.469,.001,.001]],0x1f222b);
    sleeve([[cuff-.013,.055,.069],[cuff+.007,.056,.07],[cuff+.012,.055,.069]],0x373944);
    sleeve([[cuff-.037,.044,.052],[cuff,.049,.061]],0x302427);
    const pants=[[.113,.065,.079],[.118,.071,.085],[.139,.074,.086],[.157,.068,.078],[.187,.076,.085],
      [.215,.071,.082],[.352,.076,.085],[.455,.069,.081],[.479,.075,.087],
      [.503,.072,.088],[.527,.075,.092],[.56,.078,.094],[.66,.08,.094],
      [.72,.076,.082],[.775,.065,.067],[.814,.042,.044]];
    garment(wool,pants.map(([y,w,d])=>section(y,w,d,hip,knee,foot)),0x292c37,
      first+3,y=>1-smooth(y,.443,.59)+.55*(1-smooth(y,.116,.27)));
    // A flared shaft overlaps the trouser hem throughout the ankle roll.
    const boot=(rows,color)=>garment(leather,rows.map(([y,z,w,d])=>
      [y,foot.x,foot.z+z,w,d]),color,first+3,y=>2-.78*smooth(y,.09,.22));
    boot([[.003,.064,.056,.14],[.01,.064,.064,.15],[.027,.064,.066,.15],
      [.032,.064,.063,.149]],0x18161b);
    boot([[.03,.064,.064,.148],[.038,.064,.064,.148],[.043,.064,.062,.144]],0x694633);
    boot([[.041,.063,.062,.146],[.063,.062,.061,.143],[.077,.053,.06,.13],
      [.091,.026,.057,.101],[.121,.015,.05,.067],[.149,.018,.048,.057],
      [.18,.021,.043,.053],[.19,.022,.038,.045]],0x302324);
    boot([[.002,.065,.001,.001],[.003,.064,.057,.14]],0x18161b);
  }
  function bind(list,material,name){
    material.vertexColors=true;
    const mesh=new T.SkinnedMesh(mergeGeometries(list),material);
    mesh.name=name;
    mesh.bind(skeleton,new T.Matrix4());
    model.add(mesh);
  }
  bind(wool,cloth(0xffffff),'SleevesAndTrousers');
  bind(leather,new T.MeshStandardMaterial({roughness:.39}),'Boots');
  const neck=loft([[1.414,0,.048,.077,.068],[1.52,0,.05,.058,.059],
    [1.599,0,.05,.062,.068]]);
  attach(bone('Neck'),neck,new T.MeshStandardMaterial({color:0xb37759}),'Neckline');
  // The ribbed wrap overlaps both the shirt and the raised winter collar.
  const wrap=loft([[1.458,0,.055,.103,.096],[1.473,0,.057,.108,.103],
    [1.487,0,.056,.104,.099],[1.492,0,.058,.099,.098],
    [1.502,0,.054,.106,.102],[1.513,0,.052,.098,.098],
    [1.523,0,.051,.089,.083],[1.524,0,.051,.056,.063]],40);
  attach(bone('Neck'),wrap,cloth(0x542632),'Scarf');
  return sculptHead(bone('Head'));
}

// Face contours, ears, hairline and expression share one vertex-coloured mesh.
// Eyelids are animated independently without rebuilding geometry each frame.
function sculptHead(head){
  const parts=[],eyes=[];
  function oval(list,color,x,y,z,w,h,d,angle=0){
    const g=new T.SphereGeometry(1,16,10);
    g.scale(w,h,d).rotateZ(angle).translate(x,y,z);
    list.push(tint(g,color));
  }
  function line(color,points,r){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    parts.push(tint(new T.TubeGeometry(path,10,r,6,false),color));
  }
  const skin=0xe2a47e,hair=0x33231f;
  const face=loft([
    [1.55,0,.084,.013,.028],[1.554,0,.083,.037,.052],
    [1.568,0,.074,.054,.069],[1.585,0,.061,.065,.084],[1.595,0,.06,.067,.087],
    [1.618,0,.05,.073,.096],[1.645,0,.047,.08,.102],
    [1.657,0,.046,.081,.099],[1.676,0,.045,.081,.099],
    [1.687,0,.044,.082,.106],[1.72,0,.041,.083,.101],
    [1.752,0,.037,.076,.092],[1.78,0,.037,.051,.069],[1.796,0,.03,.002,.003]
  ],48);
  tint(face,skin);
  const {position,color}=face.attributes;
  for(let i=0;i<position.count;i++){
    const y=position.getY(i),x=Math.abs(position.getX(i)),z=position.getZ(i);
    const jaw=1-T.MathUtils.smoothstep(y,1.576,1.625-.012*Math.cos(x*56));
    const shade=new T.Color(skin).lerp(new T.Color(0x71463a),jaw*.55);
    if(z>.11){
      const socket=Math.exp(-(((y-1.667)/.014)**2+((x-.033)/.023)**2));
      position.setZ(i,z-.006*socket);
      shade.multiplyScalar(1-.38*socket);
    }
    color.setXYZ(i,shade.r,shade.g,shade.b);
  }
  face.computeVertexNormals();
  parts.push(face);
  // Nose bridge, tip and lips
  parts.push(tint(loft([[1.616,0,.149,.007,.006],[1.622,0,.152,.014,.017],
    [1.63,0,.153,.013,.019],[1.66,0,.143,.009,.012],[1.679,0,.139,.012,.01],[1.69,0,.134,.009,.009]]),0xd99a73));
  line(0x70352e,[[-.026,1.596,.138],[-.012,1.597,.146],[0,1.595,.148],[.014,1.597,.146],[.026,1.596,.138]],.0018);
  oval(parts,0xb96c59,0,1.592,.145,.019,.003,.003);
  for(const s of [-1,1]){
    oval(parts,0xcb8666,s*.081,1.641,.042,.014,.026,.017);
    oval(parts,0x965342,s*.089,1.642,.05,.005,.015,.009);
    oval(parts,0xcd8862,s*.011,1.623,.153,.009,.006,.009);
    oval(parts,0x763e34,s*.009,1.62,.161,.004,.002,.003);
    const x=s*.032;
    oval(eyes,0xb49682,x,1.664,.133,.016,.0068,.007);
    oval(eyes,0x384343,x,1.664,.139,.0066,.0068,.0028);
    oval(eyes,0x211c20,x,1.664,.141,.0038,.0048,.0016);
    oval(eyes,0xfff2d5,x+.002,1.667,.142,.0011,.0011,.001);
    line(hair,[[s*.013,1.681,.146],[x,1.684,.142],[s*.045,1.685,.134],[s*.055,1.681,.122]],.003);
    line(0x6a3b31,[[s*.017,1.664,.14],[x,1.671,.14],[s*.047,1.665,.132]],.0015);
    oval(parts,hair,s*.076,1.684,.065,.009,.033,.019,-s*.09);
  }
  const cap=loft([[1.574,0,.021,.059,.075],[1.59,0,.03,.079,.097],
    [1.63,0,.033,.087,.11],[1.685,0,.034,.091,.115],
    [1.74,0,.034,.089,.114],[1.779,0,.034,.068,.086],[1.8,0,.034,.002,.004]],48);
  const v=cap.attributes.position;
  for(let i=0;i<v.count;i++){
    const z=v.getZ(i),x=v.getX(i),y=v.getY(i);
    const edge=T.MathUtils.smoothstep(z,-.016,.115);
    const lift=(1.74-y)*.9*edge;
    if(y<1.74)v.setY(i,y+lift+.003*Math.sin(185*x));
  }
  cap.computeVertexNormals();
  parts.push(tint(cap,hair));
  for(let i=-6;i<=6;i++){
    const x=i*.011,back=.032-.108*Math.sqrt(1-(x/.09)**2);
    line(i%2?0x49332b:0x392722,[[x*.86,1.595,back+.012],[x,1.635,back-.003],[x+.009,1.706,back]],.00135);
  }
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.76,emissive:0x28140f,emissiveIntensity:.42});
  attach(head,mergeGeometries(parts),mat,'Face');
  const gaze=mergeGeometries(eyes);
  gaze.translate(0,-1.664,0);
  const eyeMesh=new T.Mesh(gaze,new T.MeshBasicMaterial({vertexColors:true}));
  eyeMesh.position.y=1.664;
  head.attach(eyeMesh);
  const open=eyeMesh.scale.y;
  let time=0;
  return dt=>{
    time=(time+dt)%4.75;
    eyeMesh.scale.y=open*T.MathUtils.smoothstep(Math.abs(time-3.1),.012,.094);
  };
}
