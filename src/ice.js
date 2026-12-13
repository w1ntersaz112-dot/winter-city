import * as T from 'three';

// Reflect the scene about y=0. Only exposed ice samples the reflection.
export function makeIce(ground, hidden, grain) {
  const target=new T.WebGLRenderTarget(1,1);
  const mirror=new T.PerspectiveCamera();
  const focus=new T.Vector3(), projection=new T.Matrix4();
  const uniforms={
    iceView:{value:projection}, iceMap:{value:target.texture},
    iceNoise:{value:grain}, hasMirror:{value:false},streetGlow:{value:0}
  };
  ground.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 snowPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n snowPoint=(modelMatrix*vec4(position,1.)).xyz;'
    );
    shader.fragmentShader=`
      varying vec3 snowPoint;
      uniform sampler2D iceMap, iceNoise;
      uniform mat4 iceView;
      uniform bool hasMirror;
      uniform float streetGlow;
      float grainAt(vec2 uv){return texture2D(iceNoise,uv).r;}
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 p=snowPoint.xz;
      vec3 eye=normalize(cameraPosition-snowPoint);
      float rangeToEye=length(cameraPosition-snowPoint);
      float drift=grainAt(p*.0019)*.56+grainAt(p*.0065)*.30+grainAt(p*.029)*.14;
      float crystals=grainAt(p*.26);
      float road=min(abs(p.x),min(abs(p.y-52.),abs(p.y+8.)));
      float worn=1.-smoothstep(2.1,4.35,road+drift*.85);
      float pressedSnow=1.-smoothstep(.15,.83,abs(road-1.42+.2*sin(p.y*.38)));
      float ice=worn*smoothstep(.42,.694,drift+.066*crystals+.084*pressedSnow);
      float powder=grainAt(p*.019)*.63+grainAt(p*.093)*.37;
      outgoingLight+=vec3(.11,.122,.14)*smoothstep(.26,.86,powder)*(1.-ice);
      outgoingLight*=.89+.19*drift+.095*crystals;
      outgoingLight+=vec3(.039,.057,.085)*(1.-ice)*smoothstep(.15,.82,drift);
      if(hasMirror && ice>.002 && rangeToEye<46.){
        vec4 clip=iceView*vec4(snowPoint,1.);
        vec2 st=clip.xy/clip.w*.5+.5;
        vec2 ripple=vec2(grainAt(p*.045),grainAt(p*.051+.28))-.5;
        st+=ripple*vec2(.005,.017)+(crystals-.5)*.008;
        vec3 reflection=texture2D(iceMap,st).rgb*.44;
        reflection+=texture2D(iceMap,st+vec2(.002,.006)).rgb*.28;
        reflection+=texture2D(iceMap,st-vec2(.002,.006)).rgb*.28;
        float fresnel=.26+.65*pow(1.-eye.y,3.);
        outgoingLight=mix(outgoingLight,reflection*vec3(.81,.93,1.)+vec3(.025,.037,.055),
          ice*fresnel*(1.-smoothstep(24.,46.,rangeToEye)));
      }
      // Mobile mode projects the reflected street onto two virtual planes.
      // No second scene render or texture readback is needed on this path.
      if(streetGlow>0. && ice>.002 && rangeToEye<42.){
        vec3 ray=vec3(-eye.x,eye.y,-eye.z);
        vec2 rough=vec2(crystals-.5,drift-.5);
        vec2 lamp=p+ray.xz*(4./max(.045,ray.y))+rough*.86;
        vec2 delta=vec2(abs(lamp.x)-6.8,mod(lamp.y+12.,16.)-8.);
        float bulb=1./(1.+dot(delta*vec2(1.7,.76),delta*vec2(1.7,.76)));
        float hit=(9.-sign(ray.x)*p.x)/max(.04,abs(ray.x));
        vec2 wall=vec2(p.y+ray.z*hit,ray.y*hit)+rough*.53;
        vec2 pane=abs(fract((wall-vec2(0.,1.54))/vec2(3.55,3.1)+.5)-.5);
        float windowLight=(1.-smoothstep(.085,.29,max(pane.x,pane.y)))*(1.-smoothstep(5.,9.,wall.y));
        float strength=ice*(1.-smoothstep(15.,42.,rangeToEye));
        vec3 bounce=vec3(.16,.255,.39)+vec3(1.,.56,.21)*streetGlow*(bulb*1.7+windowLight*.46);
        outgoingLight=mix(outgoingLight,bounce,strength*.54);
      }
      float sparkle=smoothstep(.86,.99,grainAt(p*.227+eye.xz*.006));
      outgoingLight+=sparkle*vec3(.29,.37,.49)*(1.-smoothstep(3.,11.,rangeToEye));
      #include <opaque_fragment>
    `);
  };
  return (renderer,scene,camera,quality,lamp)=>{
    const enabled=quality==='high';
    uniforms.streetGlow.value=quality==='fluid'?lamp:0;
    uniforms.hasMirror.value=enabled;
    if(!enabled)return;
    const canvas=renderer.domElement;
    const ratio=Math.min(.52,920/Math.max(canvas.width,canvas.height));
    target.setSize(Math.max(1,Math.round(canvas.width*ratio)),Math.max(1,Math.round(canvas.height*ratio)));
    mirror.copy(camera,false);
    mirror.position.y*=-1;
    camera.getWorldDirection(focus);
    focus.y*=-1;
    mirror.up.set(0,-1,0);
    mirror.lookAt(focus.add(mirror.position));
    mirror.updateMatrixWorld();
    projection.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    const previous=renderer.getRenderTarget();
    for(const obj of hidden)obj.visible=false;
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene,mirror);
    } finally {
      renderer.setRenderTarget(previous);
      for(const obj of hidden)obj.visible=true;
    }
  };
}
