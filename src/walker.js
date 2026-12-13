import * as T from 'three';
import { fitRig } from './tailoring.js';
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
    g.scale(.83,.88,.98);
    return accessory(head,g,mat,0,1.727,.038);
  };
  lathe([[0,-.013],[.145,-.013],[.19,-.008],[.193,.001],[.19,.006],[.132,.014],
    [.131,.046],[.116,.122],[.109,.131],[.088,.132],[.068,.107],[0,.099]],black);
  lathe([[.133,.018],[.133,.028],[.127,.059],[.124,.06]],trim);
  accessory(head,new T.BoxGeometry(.012,.029,.052),black,-.108,1.758,.031);

  // The new panels share the original skeleton. Each row blends the spine
  // with the hips, and each side of the hem follows its own thigh.
  const skeleton=new T.Skeleton(['Hips','Abdomen','Torso','Chest','UpperLegL','UpperLegR'].map(bone));
  const rows=[
    [.615,.248,.193,.061],[.625,.248,.193,.061],[.74,.239,.181,.06],
    [.865,.223,.167,.06],[.965,.199,.149,.056],[1.04,.181,.142,.051],
    [1.12,.177,.138,.049],[1.23,.19,.139,.049],[1.34,.213,.143,.047],
    [1.395,.223,.135,.045],[1.429,.217,.132,.045],[1.455,.195,.114,.045],
    [1.47,.157,.102,.043],[1.487,.091,.081,.043]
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
  panel('Coat',black,rows,0,2*Math.PI);
  // Fit shirt and folded lapels to the chest surface instead of floating
  // rigid accessories above the front of the coat.
  function inset(name,material,sections){
    const points=[],uv=[],triangles=[];
    const width=10;
    for(const [j,[y,left,right,z]] of sections.entries()){
      for(let i=0;i<=width;i++){
        const t=i/width,x=T.MathUtils.lerp(left,right,t);
        points.push(x,y,z-1.6*x*x+.002*Math.sin(t*Math.PI));
        uv.push(t,y);
        const b=j*(width+1)+i,a=b-width-1;
        if(i&&j)triangles.push(a-1,a,b,b,b-1,a-1);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(triangles);
    g.computeVertexNormals();
    material.side=T.DoubleSide;
    accessory(bone('Chest'),g,material,0,0,0).name=name;
  }
  inset('Shirt',cloth(0xe4dbce),[[1.27,-.003,.003,.195],[1.345,-.042,.042,.197],
    [1.4,-.067,.067,.193],[1.45,-.08,.08,.173],[1.474,-.073,.073,.15]]);
  inset('Tie',cloth(0x731d29),[[1.27,-.002,.002,.2],[1.305,-.018,.018,.202],
    [1.4,-.011,.011,.201],[1.422,-.02,.02,.194],[1.443,-.015,.015,.182]]);
  for(const s of [-1,1]){
    const lapel=[[1.255,.002,.008,.2],[1.345,.035,.086,.206],[1.407,.057,.136,.201],
      [1.414,.059,.097,.197],[1.424,.062,.123,.192],[1.464,.078,.099,.173]];
    inset('Lapel',trim,lapel.map(([y,l,r,z])=>s>0?[y,l,r,z]:[y,-r,-l,z]));
  }
  panel('Belt',trim,[[.986,.201,.154,.055],[1.04,.19,.15,.051]],1.48,4.8);
  panel('Collar',trim,[[1.406,.185,.153,.045],[1.453,.158,.147,.039],[1.511,.136,.128,.036],[1.52,.133,.127,.036],[1.523,.124,.119,.036]],.72,5.56);
  panel('Seam',trim,rows.map(([y,w,d,z])=>[y,w,d+.002,z]),3.127,3.156,2);
  for(const s of [-1,1]){
    for(const [y,z] of [[1.016,-.088],[1.08,.181],[1.17,.184],[1.26,.187]]){
      const button=new T.SphereGeometry(.014,16,10);
      button.scale(1,1,.48);
      accessory(bone(y>1.26?'Chest':y>1.05?'Torso':'Abdomen'),button,horn,s*.079,y,z);
    }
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
    aim(right,foreRight,-.067,-.254,-.119+.012*swing);
    aim(foreRight,handR,.087,-.135,.19-.009*swing);
    aim(left,foreLeft,.046,-.258,-.032-.084*swing);
    aim(foreLeft,handL,.011,-.248,.026-.066*Math.cos(a-.56));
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

  walk.weight=run.weight=0;
  mixer.update(.2);
  model.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(model,true);
  const scale=1.8/(box.max.y-box.min.y);
  gltf.scene.scale.setScalar(scale);
  gltf.scene.position.y=-box.min.y*scale;
  model.updateMatrixWorld(true);
  const blink=fitRig(model,cloth);
  // Sample the arm targets against the adjusted bone lengths, before dressing.
  const stroll=mixer.clipAction(promenade(gltf.scene,walk.getClip())).play();
  stroll.weight=0;
  dress(model);
  model.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=true;
    o.frustumCulled=false;
  });
  model.name='Walker';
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
    blink(dt);
  };
}
