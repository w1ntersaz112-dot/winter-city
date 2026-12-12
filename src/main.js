import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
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
const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: !isMobile, powerPreference: 'high-performance', alpha: false,
});
let pixelRatio = Math.min(devicePixelRatio || 1, isMobile ? 1.6 : 1.75);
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
  model: null,
  mixer: null,
  actions: {},
  current: null,
  headBone: null,
  chestBone: null,
  headBase: new THREE.Quaternion(),
  chestBase: new THREE.Quaternion(),
  pos: new THREE.Vector3(1.6, 0, 12),
  yaw: Math.PI,
  speed: 0,
  walkSpeed: 1.3,
  stepDist: 0,
  ready: false,
  lookTimer: 4,
  lookPhase: 0,
  lookTarget: 0,
  lookValue: 0,
  blinkT: 0,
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
  gr.addColorStop(0, 'rgba(20,30,50,0.42)');
  gr.addColorStop(0.55, 'rgba(20,30,50,0.16)');
  gr.addColorStop(1, 'rgba(20,30,50,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const contact = new THREE.Mesh(
  new THREE.PlaneGeometry(1.5, 1.5),
  new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
);
contact.rotation.x = -Math.PI / 2;
contact.position.y = 0.05;
scene.add(contact);

// a small fedora, positioned from the head bone every frame
const headWorld = new THREE.Vector3();
const headQuat = new THREE.Quaternion();

const loader = new GLTFLoader();
loader.load(
  'assets/models/citizen.glb',
  (gltf) => {
    const root = gltf.scene;
    const holder = new THREE.Group();
    holder.add(root);

    player.mixer = new THREE.AnimationMixer(root);
    const clips = {};
    for (const clip of gltf.animations) clips[clip.name.replace(/^.*\|/, '')] = clip;
    player.clips = clips;

    const idle = clips['Idle_Neutral'] || clips['Idle'] || gltf.animations[0];
    const walk = clips['Walk'] || gltf.animations[1] || gltf.animations[0];
    player.actions.idle = player.mixer.clipAction(idle);
    player.actions.walk = player.mixer.clipAction(walk);
    player.actions.walk.timeScale = 0.95;
    player.actions.idle.play();
    player.current = 'idle';

    // normalise height to 1.8 m
    player.mixer.update(0.2);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const s = 1.8 / size.y;
    holder.scale.setScalar(s);
    holder.position.set(0, -box.min.y * s, 0);
    holder.rotation.y = 0;

    const bones = [];
    root.traverse((o) => {
      if (o.isBone) bones.push(o);
      if (o.isMesh) {
        o.frustumCulled = false;
        if (o.material) {
          o.material.roughness = Math.min(1, (o.material.roughness ?? 0.9) + 0.05);
          o.material.metalness = 0;
        }
      }
    });
    const byName = (re) => bones.find((b) => re.test(b.name));
    player.headBone = byName(/^head$|head/i);
    player.chestBone = byName(/chest|spine\.00??3|spine_03/i);
    if (player.headBone) player.headBase.copy(player.headBone.quaternion);
    if (player.chestBone) player.chestBase.copy(player.chestBone.quaternion);

    player.root.add(holder);
    player.holder = holder;
    player.model = root;
    player.ready = true;
    addFedora(player.headBone, s);
    console.log('citizen ready. bones:', bones.length,
      '| head:', player.headBone?.name, '| chest:', player.chestBone?.name,
      '| clips:', Object.keys(clips).join(','), '| scale:', s.toFixed(3));
    modelLoaded = true;
    tryFinish();
  },
  (e) => {
    if (e.total) UI.bar.style.width = Math.round((e.loaded / e.total) * 100) + '%';
  },
  (err) => {
    console.error('citizen load failed', err);
    // simple stand-in so the walk still works
    const m = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 1.1, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.9 })
    );
    m.position.y = 0.95;
    player.root.add(m);
    player.ready = true;
    modelLoaded = true;
    tryFinish();
  }
);

const hat = new THREE.Group();
function addFedora(headBone, scale) {
  if (!headBone) return;
  const felt = new THREE.MeshStandardMaterial({ color: 0x22242c, roughness: 0.94 });
  const band = new THREE.MeshStandardMaterial({ color: 0x141519, roughness: 0.8 });
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.195, 0.016, 18), felt);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.132, 0.14, 16), felt);
  crown.position.y = 0.077;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.134, 0.134, 0.035, 16), band);
  ring.position.y = 0.026;
  hat.add(brim, crown, ring);
  hat.scale.setScalar(1);
  scene.add(hat);
}

/* ----------------------------- input ----------------------------- */
const input = {
  moveX: 0, moveZ: 0,
  yaw: 0, pitch: 0.12,
  keys: new Set(),
  stickId: null, stickOrigin: { x: 0, y: 0 },
  lookId: null, lookPrev: { x: 0, y: 0 },
  interacting: false,
};

const activePointers = new Map();

function onPointerDown(e) {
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
  activePointers.set(e.pointerId, e);
  try { canvas.setPointerCapture?.(e.pointerId); } catch (_) { /* synthetic pointer */ }
}

function onPointerMove(e) {
  if (state !== 'playing') return;
  if (e.pointerId === input.stickId) {
    const dx = e.clientX - input.stickOrigin.x;
    const dy = e.clientY - input.stickOrigin.y;
    const max = 52;
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, len / max);
    input.moveX = (dx / len) * k;
    input.moveZ = -(dy / len) * k;
    UI.stickKnob.style.transform = `translate(calc(-50% + ${(dx / len) * k * 34}px), calc(-50% + ${(dy / len) * k * 34}px))`;
  } else if (e.pointerId === input.lookId) {
    const dx = e.clientX - input.lookPrev.x;
    const dy = e.clientY - input.lookPrev.y;
    input.lookPrev = { x: e.clientX, y: e.clientY };
    input.yaw -= dx * 0.0042;
    input.pitch = THREE.MathUtils.clamp(input.pitch + dy * 0.0028, -0.22, 0.6);
  }
}

function onPointerUp(e) {
  if (e.pointerId === input.stickId) {
    input.stickId = null;
    input.moveX = 0;
    input.moveZ = 0;
    UI.stick.classList.remove('on');
  }
  if (e.pointerId === input.lookId) input.lookId = null;
  activePointers.delete(e.pointerId);
}

canvas.addEventListener('pointerdown', onPointerDown);
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', onPointerUp);
canvas.addEventListener('pointercancel', onPointerUp);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

addEventListener('keydown', (e) => {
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
  const dist = 3.9;
  camTarget.set(player.pos.x, player.pos.y + 1.35, player.pos.z);
  const cp = Math.cos(input.pitch);
  camDesired.set(
    camTarget.x + Math.sin(input.yaw) * dist * cp,
    camTarget.y + Math.sin(input.pitch) * dist + 0.35,
    camTarget.z + Math.cos(input.yaw) * dist * cp
  );
  // keep the camera out of houses: march from the player outwards and stop before a wall
  let safe = 0.9;
  for (let i = 1; i <= 14; i++) {
    const d = 0.9 + ((dist - 0.9) * i) / 14;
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
  const k = snap ? 1 : 1 - Math.exp(-dt * 7.5);
  camActual.lerp(camDesired, k);
  camera.position.copy(camActual);
  camera.lookAt(camTarget.x, camTarget.y + 0.05, camTarget.z);
}

/* ----------------------------- state ----------------------------- */
let state = 'loading';
let playTime = 0;
let bellTimer = 38;
let activeLantern = null;
let noteOpen = false;
let frames = 0;
let fpsAccum = 0;
let lowFpsStreak = 0;

let modelLoaded = false;
let worldLoaded = false;

function tryFinish() {
  if (modelLoaded && worldLoaded) finishLoading();
}

world.ready.then(() => {
  worldLoaded = true;
  tryFinish();
});

function finishLoading() {
  if (state !== 'loading') return;
  state = 'menu';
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
  input.pitch = 0.12;
  updateCamera(0, true);
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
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
  noteOpen = true;
  activeLantern = lantern;
  state = 'note';
  UI.noteTitle.textContent = lantern.title;
  UI.noteText.textContent = lantern.text;
  UI.overlay.classList.remove('hide');
  show(UI.screenNote);
}

function closeNote() {
  noteOpen = false;
  UI.prompt.classList.remove('on');
  if (pendingEnd) {
    pendingEnd = false;
    UI.overlay.classList.add('hide');
    setTimeout(finishWalk, 260);
    state = 'playing';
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
const lookQ = new THREE.Quaternion();
const upAxis = new THREE.Vector3(0, 1, 0);

function tick() {
  requestAnimationFrame(tick);
  frame(Math.min(0.05, clock.getDelta()), clock.elapsedTime);
  renderer.render(scene, camera);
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
    adaptiveQuality(dt);
  } else if (state === 'menu' || state === 'end') {
    idleCamera(dt);
    updatePlayer(dt, t, true);
  } else if (state === 'paused') {
    updateCamera(dt);
  }

  if (player.mixer) player.mixer.update(state === 'paused' ? 0 : dt);
  applyProceduralMotion(dt, t);
  updateContactShadow();
  world.update(dt, t, camera, player.pos);
  audio.setListener(camera);
  const near = world.highestLampNear(player.pos);
  audio.setLamp(near.lamp, near.dist);
}

function updateInteractionHint() {
  const { lantern, dist } = nearestLantern();
  if (lantern && dist < 3.0) {
    UI.prompt.classList.add('on');
    UI.promptBtn.textContent = `Зажечь фонарь · ${lantern.title}`;
    activeLantern = lantern;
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

  const targetSpeed = mag * player.walkSpeed;
  player.speed += (targetSpeed - player.speed) * Math.min(1, dt * 6);
  if (player.speed > 0.02 && len > 0.001) {
    player.pos.x += dirX * player.speed * dt;
    player.pos.z += dirZ * player.speed * dt;
    const targetYaw = Math.atan2(dirX, dirZ);
    let diff = ((targetYaw - player.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    player.yaw += diff * Math.min(1, dt * 5.5);
    // footsteps
    player.stepDist += player.speed * dt;
    if (player.stepDist > 0.72) {
      player.stepDist = 0;
      audio.step(player.pos.x, player.pos.y, player.pos.z);
    }
  }
  world.resolveCollisions(player.pos, 0.36);
  player.root.position.set(player.pos.x, player.pos.y, player.pos.z);
  player.root.rotation.y = player.yaw;

  // animation blend
  if (player.actions.idle && player.actions.walk) {
    const wantWalk = player.speed > 0.16;
    const desired = wantWalk ? 'walk' : 'idle';
    if (desired !== player.current) {
      const from = player.actions[player.current];
      const to = player.actions[desired];
      to.reset();
      to.enabled = true;
      to.setEffectiveWeight(1);
      to.play();
      if (from) from.crossFadeTo(to, 0.45, false);
      player.current = desired;
    }
    player.actions.walk.setEffectiveTimeScale(0.82 + Math.min(1, player.speed / player.walkSpeed) * 0.22);
  }
}

function applyProceduralMotion(dt, t) {
  const p = player;
  if (!p.ready) return;

  // breathing
  if (p.chestBone) {
    const breath = Math.sin(t * 1.25) * 0.5 + 0.5;
    p.chestBone.scale.set(1 + breath * 0.012, 1 + breath * 0.018, 1 + breath * 0.012);
  }

  // occasional glances left / right
  if (p.headBone) {
    p.lookTimer -= dt;
    if (p.lookTimer <= 0 && p.lookPhase === 0) {
      const side = Math.random() < 0.5 ? -1 : 1;
      p.lookTarget = side * (0.32 + Math.random() * 0.34);
      p.lookPhase = 1;
      p.lookTimer = 2.6;
    } else if (p.lookPhase === 1) {
      p.lookValue += (p.lookTarget - p.lookValue) * Math.min(1, dt * 2.4);
      if (Math.abs(p.lookTarget - p.lookValue) < 0.02 && p.lookTimer <= 0) {
        p.lookPhase = 2;
        p.lookTimer = 1.4 + Math.random() * 1.6;
      }
    } else if (p.lookPhase === 2) {
      if (p.lookTimer <= 0) {
        p.lookTarget = 0;
        p.lookPhase = 3;
      }
    } else if (p.lookPhase === 3) {
      p.lookValue += (0 - p.lookValue) * Math.min(1, dt * 2.2);
      if (Math.abs(p.lookValue) < 0.02) {
        p.lookPhase = 0;
        p.lookValue = 0;
        p.lookTimer = 3.5 + Math.random() * 4.5;
      }
    }
    if (p.lookValue !== 0) {
      lookQ.setFromAxisAngle(upAxis, p.lookValue);
      p.headBone.quaternion.copy(p.headBase).premultiply(lookQ);
    } else {
      // keep the mixer's own pose
    }
  }

  // fedora follows the head bone in world space
  if (p.headBone && hat.children.length) {
    p.headBone.getWorldPosition(headWorld);
    p.headBone.getWorldQuaternion(headQuat);
    hat.position.set(headWorld.x, headWorld.y + 0.14, headWorld.z);
    hat.quaternion.slerp(headQuat, 0.6);
  }
}

function updateContactShadow() {
  contact.position.set(player.pos.x, 0.05, player.pos.z);
  const h = 1.0 - Math.min(0.4, player.speed * 0.1);
  contact.scale.set(h, h, 1);
}

let menuAngle = 0;
function idleCamera(dt) {
  menuAngle += dt * 0.12;
  const r = 4.6;
  const tx = player.pos.x + Math.sin(menuAngle) * r;
  const tz = player.pos.z + Math.cos(menuAngle) * r;
  camActual.lerp(new THREE.Vector3(tx, 2.3 + Math.sin(menuAngle * 0.6) * 0.2, tz), 1 - Math.exp(-dt * 2));
  camera.position.copy(camActual);
  camera.lookAt(player.pos.x, 1.3, player.pos.z);
}

function adaptiveQuality(dt) {
  frames++;
  fpsAccum += dt;
  if (fpsAccum < 2) return;
  const fps = frames / fpsAccum;
  frames = 0;
  fpsAccum = 0;
  if (fps < 42) {
    lowFpsStreak++;
    if (lowFpsStreak >= 2 && pixelRatio > 0.9) {
      pixelRatio = Math.max(0.85, pixelRatio - 0.2);
      renderer.setPixelRatio(pixelRatio);
    }
  } else {
    lowFpsStreak = 0;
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
    l.mat.emissiveIntensity = 0.06;
    l.glow.scale.setScalar(1.4);
  }
  playTime = 0;
  player.pos.set(1.6, 0, 12);
  player.yaw = Math.PI;
  pendingEnd = false;
  updateCounter();
  $('start').click();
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

/* boot */
UI.counter.textContent = `0 / ${world.lanterns.length}`;
resize();
updateCamera(0, true);
$('start').disabled = true;
tick();
setTimeout(() => { if (state === 'loading') finishLoading(); }, 9000);

window.__winter = {
  player, input, world, camera,
  state: () => state,
  // ручной шаг кадра: полезно, когда вкладка скрыта и requestAnimationFrame спит
  step: (seconds = 0.05, count = 1) => {
    for (let i = 0; i < count; i++) frame(seconds, clock.elapsedTime + i * seconds);
    renderer.render(scene, camera);
  },
};
