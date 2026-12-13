import * as THREE from 'three';
import { makeWalker } from './walker.js';
import { createWorld } from './world.js';
import { WinterAudio } from './audio.js';

/* ------------------------------------------------------------------ *
 *  «Зимний город» — неспешная прогулка
 * ------------------------------------------------------------------ */

const $ = (id) => document.getElementById(id);
const canvas = $('c');

const UI = {
  overlay: $('overlay'),
  screenStart: $('screenStart'),
  screenPause: $('screenPause'),
  screenNote: $('screenNote'),
  screenEnd: $('screenEnd'),
  noteTitle: $('noteTitle'),
  noteText: $('noteText'),
  hud: $('hud'),
  counter: $('counter'),
  prompt: $('prompt'),
  promptBtn: $('promptBtn'),
  loading: $('loading'),
  bar: $('bar'),
  toast: $('toast'),
  sound: $('sound'),
  pause: $('pause'),
  stick: $('stick'),
  stickKnob: $('stickKnob'),
  hint: $('hint'),
  endStats: $('endStats'),
};

/* ------------------------------ setup ---------------------------- */
const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints>1 && matchMedia('(pointer:coarse)').matches);
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: !isMobile, powerPreference: 'high-performance', alpha: false,
});
const nativeRatio=Math.min(devicePixelRatio||1,isMobile?2:1.75);
let pixelRatio=Math.min(nativeRatio,1.65);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.1, 500);
camera.position.set(0, 2.2, 6);

const world = createWorld(scene);
const audio = new WinterAudio();

/* ----------------------------- player ---------------------------- */
const player = {
  root: new THREE.Group(),
  pos: new THREE.Vector3(0, 0, 116),
  yaw: Math.PI,
  speed: 0,
};
player.root.position.copy(player.pos);
scene.add(player.root);

// soft contact shadow
const shadowTex = (() => {
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(12,21,39,0.72)');
  gr.addColorStop(0.55, 'rgba(12,21,39,0.30)');
  gr.addColorStop(1, 'rgba(20,30,50,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const contact = new THREE.Mesh(
  new THREE.PlaneGeometry(1.28, 1.0),
  new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
);
contact.rotation.x = -Math.PI / 2;
contact.position.y = 0.05;
scene.add(contact);

let animate = () => {};
function footstep(side) {
  world.tracks.step(player.pos,player.yaw,side);
  audio.step(player.pos.x,0,player.pos.z);
}

/* ----------------------------- input ----------------------------- */
const input = {
  moveX: 0, moveZ: 0,
  yaw: 0, pitch: 0.12,
  keys: new Set(),
  stickId: null, stickOrigin: { x: 0, y: 0 },
  lookId: null, lookPrev: { x: 0, y: 0 },
  sprint: false,
};

function setSprint(on){
  input.sprint=on;
  $('sprint').setAttribute('aria-pressed',String(on));
}
$('sprint').onclick=()=>{if(state==='playing')setSprint(!input.sprint);};
function clearInput() {
  input.keys.clear();
  setSprint(false);
  input.moveX=input.moveZ=0;
  input.stickId=input.lookId=null;
  UI.stick.classList.remove('on');
}
addEventListener('blur',clearInput);

function onPointerDown(e) {
  if(state==='portrait'){
    if(input.lookId!==null)return;
    input.lookId=e.pointerId;
    input.lookPrev.x=e.clientX;
    canvas.setPointerCapture(e.pointerId);
    return;
  }
  if (state !== 'playing') return;
  const isLeft = e.clientX < innerWidth * 0.5;
  const touch = e.pointerType !== 'mouse';
  if (isLeft && touch && input.stickId === null) {
    input.stickId = e.pointerId;
    input.stickOrigin = { x: e.clientX, y: e.clientY };
    UI.stick.style.left = e.clientX + 'px';
    UI.stick.style.top = e.clientY + 'px';
    UI.stick.classList.add('on');
    UI.stickKnob.style.transform = 'translate(-50%,-50%)';
  } else if (input.lookId === null) {
    input.lookId = e.pointerId;
    input.lookPrev = { x: e.clientX, y: e.clientY };
  }
  try { canvas.setPointerCapture?.(e.pointerId); } catch (_) { /* synthetic pointer */ }
}

function onPointerMove(e) {
  if(state==='portrait' && input.lookId===e.pointerId){
    studioYaw+=(e.clientX-input.lookPrev.x)*.012;
    input.lookPrev.x=e.clientX;
    return;
  }
  if (state !== 'playing') return;
  if (e.pointerId === input.stickId) {
    const dx = e.clientX - input.stickOrigin.x;
    const dy = e.clientY - input.stickOrigin.y;
    const max=THREE.MathUtils.clamp(Math.min(innerWidth,innerHeight)*.135,42,62);
    const len = Math.hypot(dx, dy) || 1;
    const k=THREE.MathUtils.smoothstep(len,5,max);
    input.moveX = (dx / len) * k;
    input.moveZ = -(dy / len) * k;
    UI.stickKnob.style.transform = `translate(calc(-50% + ${(dx / len) * k * 34}px), calc(-50% + ${(dy / len) * k * 34}px))`;
  } else if (e.pointerId === input.lookId) {
    const dx = e.clientX - input.lookPrev.x;
    const dy = e.clientY - input.lookPrev.y;
    input.lookPrev = { x: e.clientX, y: e.clientY };
    const sensitivity=(e.pointerType==='mouse' ? .0042 : Math.PI/Math.max(390,innerWidth*.9))*settings.look;
    input.yaw -= dx*sensitivity;
    input.pitch = THREE.MathUtils.clamp(input.pitch + dy * 0.0028 * settings.look, -0.22, 0.6);
  }
}

function onPointerUp(e) {
  if (e.pointerId === input.stickId) {
    input.stickId = null;
    input.moveX = 0;
    input.moveZ = 0;
    UI.stick.classList.remove('on');
    setSprint(false);
  }
  if (e.pointerId === input.lookId) input.lookId = null;
}

canvas.addEventListener('pointerdown', onPointerDown);
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', onPointerUp);
canvas.addEventListener('pointercancel', onPointerUp);
canvas.addEventListener('lostpointercapture',onPointerUp);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

addEventListener('keydown', (e) => {
  if(state==='portrait' && e.code==='Escape'){closePortrait();return;}
  if (e.repeat || (state !== 'playing' && state !== 'paused')) return;
  if (state === 'paused' && e.code !== 'Escape') return;
  input.keys.add(e.code);
  if (e.code === 'Escape') { if (state === 'playing') pause(); else if (state === 'paused') resume(); }
  if (e.code === 'KeyF' || e.code === 'KeyE') tryInteract();
  if (['ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => input.keys.delete(e.code));

function readKeyboard() {
  const k = input.keys;
  let x = 0, z = 0;
  if (k.has('KeyW') || k.has('ArrowUp')) z += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) z -= 1;
  if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
  if (x || z) {
    const l = Math.hypot(x, z);
    input.moveX = x / l;
    input.moveZ = z / l;
  } else if (input.stickId === null) {
    input.moveX = 0;
    input.moveZ = 0;
  }
}

/* ----------------------------- camera ---------------------------- */
const camTarget = new THREE.Vector3();
const camDesired = new THREE.Vector3();
let camActual = new THREE.Vector3(0, 2.2, 6);

function insideBuilding(x, z, pad = 0.28) {
  for (const c of world.colliders) {
    if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) return true;
  }
  return false;
}

function updateCamera(dt, snap = false) {
  if(camera.fov!==settings.fov){
    camera.fov=settings.fov;
    camera.updateProjectionMatrix();
  }
  const dist = settings.distance;
  camTarget.set(player.pos.x, player.pos.y + 1.35, player.pos.z);
  const cp = Math.cos(input.pitch);
  camDesired.set(
    camTarget.x + Math.sin(input.yaw) * dist * cp,
    camTarget.y + Math.sin(input.pitch) * dist + 0.35,
    camTarget.z + Math.cos(input.yaw) * dist * cp
  );
  // keep the camera out of houses: march from the player outwards and stop before a wall
  let safe = 0.32;
  for (let i = 1; i <= 14; i++) {
    const d = 0.32 + ((dist - 0.32) * i) / 14;
    const px = camTarget.x + Math.sin(input.yaw) * d * cp;
    const pz = camTarget.z + Math.cos(input.yaw) * d * cp;
    if (insideBuilding(px, pz)) break;
    safe = d;
  }
  if (safe < dist) {
    camDesired.set(
      camTarget.x + Math.sin(input.yaw) * safe * cp,
      camTarget.y + Math.sin(input.pitch) * safe + 0.35,
      camTarget.z + Math.cos(input.yaw) * safe * cp
    );
  }
  camDesired.y = Math.max(0.75, camDesired.y);
  const k = snap || safe < dist ? 1 : 1 - Math.exp(-dt * 7.5);
  camActual.lerp(camDesired, k);
  camera.position.copy(camActual);
  camera.lookAt(camTarget.x, camTarget.y + 0.05, camTarget.z);
}

/* ----------------------------- state ----------------------------- */
let state = 'loading';
let playTime = 0;
let bellTimer = 38;

let frames = 0;
let fpsAccum = 0;
let bestInterval=Infinity,slowWindows=0,fastWindows=0;
let lastFrame=0;
const fpsLabel=$('fpsLabel');

function finishLoading() {
  if (state !== 'loading') return;
  state = 'menu';
  UI.bar.style.width='100%';
  UI.loading.classList.add('done');
  $('start').disabled = false;
}

function startGame() {
  audio.init().then(() => {
    audio.setMuted(store.muted);
    audio.ui(520);
  });
  state = 'playing';
  UI.overlay.classList.add('hide');
  UI.hud.classList.add('on');
  UI.hint.classList.add('on');
  setTimeout(() => UI.hint.classList.remove('on'), 7000);
  input.yaw = 0;
  input.pitch = .075;
  updateCamera(0, true);
  updateInteractionHint();
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  clearInput();
  UI.hint.classList.remove('on');
  UI.overlay.classList.remove('hide');
  show(UI.screenPause);
  audio.ui(420);
}

function resume() {
  if (state !== 'paused') return;
  state = 'playing';
  UI.overlay.classList.add('hide');
  audio.ui(620);
}

function show(screen) {
  [UI.screenStart, UI.screenPause, UI.screenNote, UI.screenEnd].forEach((s) => s.classList.add('hidden'));
  screen.classList.remove('hidden');
}

function showNote(lantern) {
  state = 'note';
  clearInput();
  UI.noteTitle.textContent = lantern.title;
  UI.noteText.textContent = lantern.text;
  UI.overlay.classList.remove('hide');
  show(UI.screenNote);
}

function closeNote() {
  UI.prompt.classList.remove('on');
  if (pendingEnd) {
    pendingEnd = false;
    finishWalk();
    return;
  }
  state = 'playing';
  UI.overlay.classList.add('hide');
}

let pendingEnd = false;

function updateCounter() {
  const n = world.lanterns.filter((l) => l.active).length;
  UI.counter.textContent = `${n} / ${world.lanterns.length}`;
  if (n === world.lanterns.length) pendingEnd = true;
}

function finishWalk() {
  state = 'end';
  UI.overlay.classList.remove('hide');
  UI.endStats.textContent = `Фонарей: ${world.lanterns.length} · Время прогулки: ${formatTime(playTime)}`;
  show(UI.screenEnd);
  audio.chime(player.pos.x, 1.6, player.pos.z, 5);
}

function formatTime(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const store = {
  get muted() { return localStorage.getItem('winter_muted') === '1'; },
  set muted(v) { localStorage.setItem('winter_muted', v ? '1' : '0'); },
  get time() { return localStorage.getItem('winter_time') || 'evening'; },
  set time(v) { localStorage.setItem('winter_time', v); },
};

function pickTime(name, instant = false) {
  if (!world.getTime) return;
  world.setTime(name, instant);
  store.time = name;
  document.querySelectorAll('[data-time]').forEach((b) => {
    b.classList.toggle('on', b.dataset.time === name);
  });
}

pickTime(store.time, true);
document.querySelectorAll('[data-time]').forEach((btn) => {
  btn.addEventListener('click', () => {
    pickTime(btn.dataset.time);
    audio.ui(540);
  });
});

/* --------------------------- interaction ------------------------- */
function nearestLantern() {
  let best = null, bestD = 1e9;
  for (const l of world.lanterns) {
    if (l.active) continue;
    const d = Math.hypot(l.x - player.pos.x, l.z - player.pos.z);
    if (d < bestD) { bestD = d; best = l; }
  }
  return { lantern: best, dist: bestD };
}

function tryInteract() {
  if (state !== 'playing') return;
  const { lantern, dist } = nearestLantern();
  if (!lantern || dist > 3.0) return;
  world.activate(lantern);
  audio.chime(lantern.x, 1.5, lantern.z, lantern.idx);
  updateCounter();
  showNote(lantern);
}

/* ----------------------------- loop ------------------------------ */
const clock = new THREE.Clock();
// Reuse the live animated mesh, with separate portrait lighting and framing.
const studio=new THREE.Scene();
const studioCamera=new THREE.PerspectiveCamera(33,1,.03,10);
const backdrop=document.createElement('canvas');
backdrop.width=backdrop.height=512;
const brush=backdrop.getContext('2d');
const gradient=brush.createRadialGradient(256,209,8,256,209,350);
gradient.addColorStop(0,'#546d87');
gradient.addColorStop(.58,'#283f59');
gradient.addColorStop(1,'#0c182b');
brush.fillStyle=gradient;
brush.fillRect(0,0,512,512);
studio.background=new THREE.CanvasTexture(backdrop);
studio.background.colorSpace=THREE.SRGBColorSpace;
const studioShadow=contact.clone();
studioShadow.scale.set(1.25,1.1,1);
studioShadow.position.set(0,0,0);
studio.add(studioShadow);
studio.add(new THREE.HemisphereLight(0xfff4e3,0x8097c4,1.56));
for(const [color,power,x,y,z] of [[0xffe2c6,2.1,2,4,3],[0xc3deff,3.8,-2,3,-2]]){
  const light=new THREE.DirectionalLight(color,power);
  light.position.set(x,y,z);
  studio.add(light);
}
let studioYaw=0,closeUp=false,walker;
function openPortrait(){
  if(state!=='paused')return;
  clearInput();
  state='portrait';
  walker=player.root.getObjectByName('Walker');
  studio.add(walker);
  studioYaw=-.22;
  closeUp=false;
  $('portraitZoom').textContent='Крупный план';
  UI.overlay.classList.add('hide');
  UI.hud.classList.remove('on');
  UI.prompt.classList.remove('on');
  $('portrait').hidden=false;
}
function closePortrait(){
  clearInput();
  player.root.add(walker);
  walker.rotation.y=0;
  state='paused';
  $('portrait').hidden=true;
  UI.overlay.classList.remove('hide');
  UI.hud.classList.add('on');
}
$('inspectOpen').onclick=openPortrait;
$('portraitBack').onclick=closePortrait;
$('portraitZoom').onclick=()=>{
  closeUp=!closeUp;
  $('portraitZoom').textContent=closeUp?'Во весь рост':'Крупный план';
};
function drawPortrait(dt){
  animate(dt,0,'stroll',footstep);
  walker.rotation.y=studioYaw;
  studioCamera.aspect=innerWidth/innerHeight;
  studioCamera.updateProjectionMatrix();
  const fit=Math.min(1,studioCamera.aspect/(closeUp ? .66 : .42));
  studioCamera.position.set(0,closeUp?1.595:1.04,(closeUp?1.16:4.52)/fit);
  studioCamera.lookAt(0,closeUp?1.579:.88,0);
  renderer.render(studio,studioCamera);
}
function tick(now) {
  requestAnimationFrame(tick);
  if(state==='portrait'){
    lastFrame=0;
    drawPortrait(Math.min(.05,clock.getDelta()));
    return;
  }
  if(state==='playing' && lastFrame && now>lastFrame) adaptiveQuality((now-lastFrame)/1000);
  lastFrame=state==='playing'?now:0;
  frame(Math.min(0.05, clock.getDelta()), clock.elapsedTime);
  world.draw(renderer,camera);
}

function frame(dt, t) {
  if (state === 'playing') {
    playTime += dt;
    readKeyboard();
    updatePlayer(dt, t);
    updateInteractionHint();
    if (bellTimer > 0) {
      bellTimer -= dt;
      if (bellTimer <= 0) audio.bell(world.bellPos.x, world.bellPos.y, world.bellPos.z);
    }
    updateCamera(dt);

  } else if (state === 'menu' || state === 'end') {
    idleCamera(dt);
    updatePlayer(dt, t, true);
  } else if (state === 'paused') {
    updateCamera(dt);
  }

  updateContactShadow();
  world.update(dt, t, camera, player.pos);
  audio.setListener(camera);
  const near = world.highestLampNear(player.pos);
  audio.setLamp(near.lamp, near.dist);
}

function updateInteractionHint() {
  const { lantern, dist } = nearestLantern();
  guide(lantern,dist);
  if (lantern && dist <= 3.0) {
    UI.hint.classList.remove("on");
    UI.prompt.classList.add('on');
    const prompt=`Зажечь фонарь · ${lantern.title}`;
    if(UI.promptBtn.textContent!==prompt) UI.promptBtn.textContent=prompt;
  } else {
    UI.prompt.classList.remove('on');
  }
}

function updatePlayer(dt, t, frozen = false) {
  const mag = frozen ? 0 : Math.min(1, Math.hypot(input.moveX, input.moveZ));
  const fwdX = -Math.sin(input.yaw);
  const fwdZ = -Math.cos(input.yaw);
  const rightX = Math.cos(input.yaw);
  const rightZ = -Math.sin(input.yaw);

  let dirX = fwdX * input.moveZ + rightX * input.moveX;
  let dirZ = fwdZ * input.moveZ + rightZ * input.moveX;
  const len = Math.hypot(dirX, dirZ);
  if (len > 0.001) { dirX /= len; dirZ /= len; }

  const gait = input.sprint || input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') ? 'run' : settings.gait;
  const targetSpeed = mag * settings.speed * ({stroll:1.27,soft:1.28,walk:2.05,run:4.15})[gait];
  player.speed += (targetSpeed-player.speed)*(1-Math.exp(-dt*10));
  const {x,z}=player.pos;
  if (!frozen && len>.001) {
    player.pos.x+=dirX*player.speed*dt;
    player.pos.z+=dirZ*player.speed*dt;
    const diff=Math.atan2(dirX,dirZ)-player.yaw;
    player.yaw+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-dt*12));
  }
  world.resolveCollisions(player.pos,.36);
  player.root.position.copy(player.pos);
  player.root.rotation.y=player.yaw;
  animate(dt,Math.hypot(player.pos.x-x,player.pos.z-z),gait,footstep);
}

function updateContactShadow() {
  contact.position.set(player.pos.x, .013, player.pos.z);
  const h = 1.0 - Math.min(0.4, player.speed * 0.1);
  contact.scale.set(h, h, 1);
}

let menuAngle = 0;
function idleCamera(dt) {
  menuAngle += dt*.19;
  const narrow=innerWidth<740;
  if(camera.fov!==56){camera.fov=56;camera.updateProjectionMatrix();}
  camera.position.set(player.pos.x+.38+.2*Math.sin(menuAngle),1.54+.1*Math.cos(menuAngle),player.pos.z+3.45);
  camera.lookAt(player.pos.x-(narrow ? .05 : 1.56),narrow ? .45 : 1.35,player.pos.z-.58);
}

// Measure browser frames, not simulation steps. A 60 Hz device should not
// sacrifice sharpness endlessly trying to reach 120 frames per second.
function adaptiveQuality(dt) {
  if(dt>.3)return;
  frames++;
  fpsAccum+=dt;
  if(dt>.005)bestInterval=Math.min(bestInterval,dt);
  if(fpsAccum<1)return;
  const fps=frames/fpsAccum;
  frames=fpsAccum=0;
  fpsLabel.textContent=Math.round(fps)+' FPS';
  const fluid=settings.quality==='fluid';
  const target=fluid?(bestInterval<.0098?120:bestInterval<.013?90:60):60;
  slowWindows=fps<target*.87 ? slowWindows+1 : 0;
  fastWindows=fps>target*.965 ? fastWindows+1 : 0;
  let next=pixelRatio;
  if(slowWindows>=2){
    next=Math.max(Math.min(nativeRatio,fluid?1:.85),pixelRatio-.16);
    slowWindows=0;
  } else if(fastWindows>=5){
    next=Math.min(nativeRatio,pixelRatio+.08);
    fastWindows=0;
  }
  if(next!==pixelRatio){
    pixelRatio=next;
    renderer.setPixelRatio(pixelRatio);
  }
}

/* ----------------------------- UI wiring ------------------------- */
$('start').addEventListener('click', startGame);
$('resume').addEventListener('click', resume);
$('pause').addEventListener('click', pause);
UI.promptBtn.addEventListener('click', tryInteract);
$('noteClose').addEventListener('click', closeNote);
$('again').addEventListener('click', () => {
  for (const l of world.lanterns) {
    l.active = false;
    l.mark.visible = true;
    l.mat.emissiveIntensity = 0.06;
    l.glow.scale.setScalar(1.4);
  }
  world.tracks.reset();
  player.speed=0;
  bellTimer=38;
  playTime = 0;
  player.pos.set(0, 0, 116);
  player.yaw = Math.PI;
  pendingEnd = false;
  updateCounter();
  startGame();
});
UI.sound.addEventListener('click', async () => {
  await audio.init();
  const next = !store.muted;
  store.muted = next;
  audio.setMuted(next);
  UI.sound.textContent = next ? '🔇' : '🔊';
  UI.sound.setAttribute('aria-label', next ? 'Включить звук' : 'Выключить звук');
});
UI.sound.textContent = store.muted ? '🔇' : '🔊';

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing') pause();
});

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 150));

/* PWA + gh-pages friendly */
if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

const defaults={quality:isMobile?'fluid':'high',meter:'off',fov:56,distance:3.15,look:1,speed:1,gait:'stroll',snow:65};
const settings={...defaults};
try {
  const saved=JSON.parse(localStorage.getItem('winter_options'));
  // v4 wrote defaults even if the player never opened settings.
  if(saved && saved.meter===undefined){
    if(saved.gait==='walk')saved.gait=defaults.gait;
    if(saved.distance===3.9)saved.distance=defaults.distance;
    if(isMobile && saved.quality==='medium')saved.quality=defaults.quality;
  }
  for(const key of Object.keys(defaults)) {
    if(saved?.[key]===undefined) continue;
    const field=$(key);
    field.value=saved[key];
    if(field.value!=='') settings[key]=typeof defaults[key]==='string'?field.value:Number(field.value);
  }
} catch {}
let appliedQuality;
function applyOptions(){
  for(const [key,value] of Object.entries(settings)){
    $(key).value=value;
    if(typeof value==='number') $(key+'Value').textContent=value+$(key).dataset.unit;
  }
  camera.fov=settings.fov;
  camera.updateProjectionMatrix();
  world.setSnow(settings.snow);
  if(appliedQuality!==settings.quality){
    appliedQuality=settings.quality;
    world.setQuality(renderer,settings.quality);
    frames=fpsAccum=slowWindows=fastWindows=0;
    bestInterval=Infinity;
    pixelRatio=Math.min(nativeRatio,settings.quality==='fluid'?1.65:nativeRatio);
    renderer.setPixelRatio(pixelRatio);
  }
  fpsLabel.hidden=settings.meter==='off';
  localStorage.setItem('winter_options',JSON.stringify(settings));
}
for(const key of Object.keys(defaults)) $(key).oninput=e=>{
  settings[key]=typeof defaults[key]==='string'?e.target.value:Number(e.target.value);
  applyOptions();
};
$('reset').onclick=()=>{Object.assign(settings,defaults);pickTime('evening');applyOptions()};
applyOptions();
UI.hint.textContent=matchMedia('(pointer:coarse)').matches?'Слева — шаги · Справа — обзор · Кнопка — бег':'WASD — идти   ·   Shift — бежать   ·   Тяните мышью для обзора   ·   E — зажечь';
function guide(l,dist){
  const hide=!l||dist<=3;
  if($('guide').hidden!==hide)$('guide').hidden=hide;
  if(!l)return;
  const label=Math.round(dist)+' м';
  if($('meters').textContent!==label)$('meters').textContent=label;
  const angle=Math.atan2(l.x-player.pos.x,player.pos.z-l.z)+input.yaw;
  $('arrow').style.transform='rotate('+Math.round(angle*180/Math.PI)+'deg)';
}

/* boot */
UI.counter.textContent = `0 / ${world.lanterns.length}`;
resize();
updateCamera(0, true);
$('start').disabled = true;
tick();
makeWalker(player.root,e=>{
  if(e.total)UI.bar.style.width=Math.round(e.loaded/e.total*95)+'%';
}).then(update=>{
  animate=update;
  requestAnimationFrame(finishLoading);
}).catch(error=>{
  console.error(error);
  document.querySelector('.load-title').textContent='Не удалось загрузить героя. Обновите страницу.';
});

window.__winter = {
  player, input, world, camera,
  state: () => state,
  // ручной шаг кадра: полезно, когда вкладка скрыта и requestAnimationFrame спит
  step: (seconds = 0.05, count = 1) => {
    for (let i = 0; i < count; i++) frame(seconds, clock.elapsedTime + i * seconds);
    world.draw(renderer,camera);
  },
};
