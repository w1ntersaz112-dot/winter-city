import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

function cloth(color,roughness=.85) {
  const wool=new T.MeshPhysicalMaterial({
    color,roughness,sheen:.46,sheenColor:0x777e8d,sheenRoughness:.76
  });
  // Fine diagonal weave and cool grazing light on the edges of the wool.
  wool.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      vec2 thread=vUv*vec2(740.,510.);
      float twill=sin(thread.x+thread.y)*cos(thread.y-thread.x);
      outgoingLight*=1.+.085*twill*(1.-smoothstep(1.,5.,length(fwidth(thread))));
      outgoingLight+=vec3(.12,.17,.245)*edge;
      outgoingLight+=diffuseColor.rgb*(.28+.57*max(0.,dot(normal,normalize(vec3(.8,.5,.3)))));
      #include <opaque_fragment>`);
  };
  wool.defines={...wool.defines,USE_UV:''};
  return wool;
}

function dress(model) {
  const black=cloth(0x191c24),trim=cloth(0x353942);
  const horn=new T.MeshStandardMaterial({color:0xbb935c,roughness:.36,metalness:.53});
  const bone=name=>model.getObjectByName(name);
  // Attach in the measured neutral pose. Object3D.attach keeps scale and orientation.
  function accessory(parent,geometry,mat,x,y,z) {
    const m=new T.Mesh(geometry,mat);
    m.position.set(x,y,z);
    parent.attach(m);
    return m;
  }
  const head=bone('Head');
  const lathe=(profile,mat)=>{
    const g=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),48);
    g.scale(.94,1,1.08);
    return accessory(head,g,mat,0,1.718,.038);
  };
  lathe([[0,-.013],[.145,-.013],[.19,-.008],[.193,.001],[.19,.006],[.132,.014],
    [.131,.046],[.116,.122],[.109,.131],[.088,.132],[.068,.107],[0,.099]],black);
  lathe([[.133,.018],[.133,.028],[.127,.059],[.124,.06]],trim);
  accessory(head,new T.BoxGeometry(.012,.029,.052),black,-.123,1.754,.031);

  // The new panels share the original skeleton. Each row blends the spine
  // with the hips, and each side of the hem follows its own thigh.
  const skeleton=new T.Skeleton(['Hips','Abdomen','Torso','Chest','UpperLegL','UpperLegR'].map(bone));
  const rows=[
    [.615,.235,.182,.061],[.625,.235,.182,.061],[.74,.224,.168,.06],
    [.865,.208,.151,.06],[.965,.185,.137,.056],[1.04,.162,.13,.051],
    [1.12,.158,.121,.049],[1.23,.172,.122,.049],[1.34,.192,.129,.047],
    [1.395,.187,.117,.045],[1.435,.119,.087,.045],[1.46,.096,.073,.043]
  ];
  function panel(name,mat,profile,start,end,segments=56) {
    const positions=[],indices=[],uv=[],bones=[],weights=[];
    profile.forEach(([y,w,d,z],j)=>{
      for(let i=0;i<=segments;i++){
        const u=i/segments,a=start+(end-start)*u;
        const x=Math.sin(a);
        const fold=Math.max(0,1-y)*.023*Math.cos(12*a);
        positions.push(x*(w+fold),y,z+Math.cos(a)*(d+fold));
        uv.push(u,y);
        const thigh=T.MathUtils.clamp((.96-y)*2.65,0,.91);
        const left=T.MathUtils.smoothstep(x,-.35,.35);
        if(y<.96){
          bones.push(0,4,5,0);
          weights.push(1-thigh,left*thigh,(1-left)*thigh,0);
        } else {
          const mix=T.MathUtils.clamp((y-.96)/.18,0,2);
          const base=Math.min(1,Math.floor(mix));
          bones.push(1+base,2+base,0,0);
          weights.push(1-(mix-base),mix-base,0,0);
        }
        if(i&&j) {
          const p=j*(segments+1)+i,q=p-segments-1;
          indices.push(q-1,q,p,p,p-1,q-1);
        }
      }
    });
    const g=new T.BufferGeometry();
    g.setIndex(indices);
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(bones,4));
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    g.computeVertexNormals();
    mat.side=T.DoubleSide;
    const mesh=new T.SkinnedMesh(g,mat);
    mesh.name=name;
    mesh.bind(skeleton,new T.Matrix4());
    model.add(mesh);
  }
  panel('Coat',black,rows,.003,2*Math.PI-.003);
  panel('Belt',trim,[[.986,.184,.141,.055],[1.04,.171,.136,.051]],1.48,4.8);
  panel('Collar',trim,[[1.383,.179,.124,.044],[1.435,.144,.123,.039],[1.513,.121,.103,.036]],.72,5.56);
  panel('Seam',trim,rows.map(([y,w,d,z])=>[y,w,d+.002,z]),3.127,3.156,2);
  for(const s of [-1,1]){
    for(const [y,z] of [[1.016,-.076],[1.1,.165],[1.21,.167],[1.32,.17]]){
      const button=new T.SphereGeometry(.014,16,10);
      button.scale(1,1,.48);
      accessory(bone(y>1.26?'Chest':y>1.05?'Torso':'Abdomen'),button,horn,s*.079,y,z);
    }
    const lapel=new T.BoxGeometry(.052,.211,.018);
    lapel.rotateZ(-s*.36);
    accessory(bone('Chest'),lapel,trim,s*.061,1.345,.162);
  }
}

// Bake a variation of the original walk once, in model space. Keeping the
// existing foot and knee tracks preserves heel contact and the coat weights.
function promenade(scene,source) {
  const clip=source.clone();
  clip.name='Promenade';
  const names=['Torso','Chest','Head','UpperArmL','LowerArmL','UpperArmR','LowerArmR'];
  const clone=scene.clone();
  const sampler=new T.AnimationMixer(clone);
  sampler.clipAction(source).play();
  const times=[],samples=names.map(()=>[]);
  const dir=new T.Vector3(),axis=new T.Vector3(),q=new T.Quaternion(),parentQ=new T.Quaternion();
  function aim(bone,child,x,y,z) {
    // Match a measured limb direction without losing the source twist.
    bone.parent.getWorldQuaternion(parentQ).invert();
    dir.set(x,y,z).normalize().applyQuaternion(parentQ);
    axis.copy(child.position).normalize().applyQuaternion(bone.quaternion);
    bone.quaternion.premultiply(q.setFromUnitVectors(axis,dir));
  }
  const originals=names.map(name=>clone.getObjectByName(name));
  const [torso,chest,head,left,foreLeft,right,foreRight]=originals;
  const handL=clone.getObjectByName('WristL'),handR=clone.getObjectByName('WristR');
  const pose=originals.map(b=>b.quaternion.clone());
  for(let i=0;i<60;i++){
    const u=i/60;
    // Restore pre-offset rotations even for constant animation tracks.
    originals.forEach((b,j)=>b.quaternion.copy(pose[j]));
    sampler.setTime(u*source.duration);
    originals.forEach((b,j)=>pose[j].copy(b.quaternion));
    const a=2*Math.PI*u;
    const swing=Math.cos(a-.24),shift=Math.sin(a-.45);
    torso.rotateX(.062).rotateZ(.038*shift);
    chest.rotateY(-.066*swing).rotateZ(-.017*shift);
    head.rotateX(-.048).rotateY(.045*swing).rotateZ(-.023*shift);
    // The right elbow stays behind the waist, the left arm trails the stride.
    aim(right,foreRight,-.101,-.18,-.086+.012*swing);
    aim(foreRight,handR,.077,-.16,.13-.009*swing);
    aim(left,foreLeft,.068,-.212,-.032-.086*swing);
    aim(foreLeft,handL,.012,-.218,.026-.066*Math.cos(a-.56));
    times.push(u*source.duration);
    originals.forEach((b,j)=>samples[j].push(...b.quaternion.toArray()));
  }
  times.push(source.duration);
  clip.tracks=clip.tracks.filter(track=>!names.some(name=>track.name===name+'.quaternion'));
  samples.forEach((values,j)=>{
    values.push(...values.slice(0,4));
    clip.tracks.push(new T.QuaternionKeyframeTrack(names[j]+'.quaternion',times,values));
  });
  sampler.stopAllAction();
  sampler.uncacheRoot(clone);
  return clip;
}



export async function makeWalker(root,progress) {
  const gltf=await new GLTFLoader().loadAsync('./assets/models/citizen.glb',progress);
  const model=new T.Group();
  model.add(gltf.scene);
  const mixer=new T.AnimationMixer(gltf.scene);
  const action=name=>mixer.clipAction(gltf.animations.find(c=>c.name.endsWith('|'+name))).play();
  const idle=action('Idle_Neutral'),walk=action('Walk'),run=action('Run');
  const stroll=mixer.clipAction(promenade(gltf.scene,walk.getClip())).play();
  walk.weight=run.weight=stroll.weight=0;
  mixer.update(.2);
  model.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(model,true);
  const scale=1.8/(box.max.y-box.min.y);
  gltf.scene.scale.setScalar(scale);
  gltf.scene.position.y=-box.min.y*scale;
  const suit=cloth(0x191c24);
  gltf.scene.traverse(o=>{
    if(!o.isMesh)return;
    if(o.material.name==='Suit')o.material=suit;
    else {
      o.material.metalness=0;
      o.material.roughness=o.material.name==='Black' ? .39 : .82;
    }
  });
  model.updateMatrixWorld(true);
  dress(model);
  model.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=true;
    o.frustumCulled=false;
  });
  root.add(model);
  let phase=0,move=0,sprint=0,style=1;
  walk.paused=run.paused=stroll.paused=true;
  return (dt,distance,gait,step)=>{
    const k=1-Math.exp(-dt*12);
    move+=((distance>dt*.015?1:0)-move)*k;
    sprint+=((gait==='run'?1:0)-sprint)*k;
    style+=((gait==='stroll'?1:0)-style)*k;
    const prev=Math.floor(phase);
    const stride=gait==='soft'? .63 : .78;
    phase+=distance/T.MathUtils.lerp(stride,1.25,sprint);
    if(Math.floor(phase)!==prev)step(prev%2 ? 1 : -1);
    idle.weight=1-move;
    walk.weight=move*(1-sprint)*(1-style);
    stroll.weight=move*(1-sprint)*style;
    run.weight=move*sprint;
    const cycle=phase*.5;
    stroll.time=walk.time=cycle%1*walk.getClip().duration;
    // Run starts on the opposite foot in the original GLB.
    run.time=(cycle+.5)%1*run.getClip().duration;
    mixer.update(dt);
  };
}
