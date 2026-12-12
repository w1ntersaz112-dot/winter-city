import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ------------------------------------------------------------------ *
 *  Зимний городок: всё построено кодом, минимум вызовов отрисовки
 * ------------------------------------------------------------------ */

export const PALETTE = {
  snow: 0xe8f1fb,
  snowShade: 0xd3e2f2,
  asphalt: 0x3b4557,
  asphaltEdge: 0x4a5568,
  wall: [0x6d5f5a, 0x7a6a5e, 0x5f5a63, 0x6b5f57, 0x746a60, 0x585461],
  brick: 0x6a4a42,
  roofSnow: 0xf2f7ff,
  wood: 0x4a3b33,
  metal: 0x2f3440,
  pine: 0x2f4a3f,
  glow: 0xffc978,
};

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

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
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();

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
    sunI: 0.75, hemiSky: '#9fb9de', hemiGround: '#4a5464', hemiI: 0.95,
    fog: '#8ea6c6', fogD: 0.019, lamp: 1, win: 1.1, mount: '#43506c', snow: '#eef4ff', stars: 0.5,
  },
  night: {
    label: 'Ночь', top: '#05091a', mid: '#132344', bottom: '#2a3f66', sun: '#cfe0ff',
    sunI: 0.42, hemiSky: '#6d88b8', hemiGround: '#333c4c', hemiI: 0.6,
    fog: '#2b3a55', fogD: 0.022, lamp: 1.3, win: 1.25, mount: '#1b2740', snow: '#dbe7fb', stars: 1,
  },
};

/* ------------------------------ world ---------------------------- */
export function createWorld(scene) {
  const colliders = [];
  const lampLights = [];
  const glowSprites = [];
  const lampGlowMats = [];
  const globeMats = [];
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
          vec3 d = normalize(vPos);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(bottom, mid, smoothstep(0.495, 0.55, h));
          col = mix(col, top, smoothstep(0.56, 0.86, h));
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * pow(sd, 8.0) * 0.35;
          col += sunColor * pow(sd, 220.0) * 1.6;
          gl_FragColor = vec4(col, 1.0);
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
  scene.add(moon);
  const fill = new THREE.DirectionalLight(0x8fb4e8, 0.55);
  fill.position.set(26, 12, 22);
  scene.add(fill);

  /* ---------------- ground ---------------- */
  const groundGeo = new THREE.PlaneGeometry(440, 440, 72, 72);
  groundGeo.rotateX(-Math.PI / 2);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const d = Math.hypot(x, z);
    const drift = Math.sin(x * 0.11) * Math.cos(z * 0.13) * 0.16 + Math.sin(x * 0.31 + z * 0.21) * 0.06;
    pos.setY(i, drift * Math.min(1, Math.max(0, (d - 12) / 20)) + 0.02);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ color: PALETTE.snow, roughness: 0.92, metalness: 0 })
  );
  ground.receiveShadow = false;
  scene.add(ground);

  // streets (slightly above snow, snow banks hide the seam)
  const roadMat = new THREE.MeshStandardMaterial({ color: PALETTE.asphalt, roughness: 0.95 });
  const mainRoad = new THREE.Mesh(new THREE.PlaneGeometry(9, 300), roadMat);
  mainRoad.rotation.x = -Math.PI / 2;
  mainRoad.position.set(0, 0.035, 0);
  scene.add(mainRoad);
  for (const cz of [-8, 52]) {
    const crossRoad = new THREE.Mesh(new THREE.PlaneGeometry(120, 9), roadMat);
    crossRoad.rotation.x = -Math.PI / 2;
    crossRoad.position.set(0, 0.033, cz);
    scene.add(crossRoad);
  }

  // tire tracks
  const trackMat = new THREE.MeshStandardMaterial({ color: 0x4e5a6c, roughness: 1 });
  for (const x of [-2.2, 2.2]) {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 300), trackMat);
    t.rotation.x = -Math.PI / 2;
    t.position.set(x, 0.037, 0);
    scene.add(t);
  }

  /* ---------------- buildings ---------------- */
  const signs = [];
  function addBuilding(cx, cz, w, d, h, facing, opts = {}) {
    const color = opts.color || pick(PALETTE.wall);
    pushBox(solid, cx, 0, cz, w, h, d, color);
    // snow roof
    pushBox(solid, cx, h, cz, w + 0.5, 0.28, d + 0.5, PALETTE.roofSnow);
    pushBox(solid, cx, h + 0.28, cz, w * 0.94, 0.16, d * 0.94, 0xdfeaf8);
    // cornice
    pushBox(solid, cx, h - 0.5, cz, w + 0.32, 0.28, d + 0.32, 0xe2ecf9);
    // door
    const doorZ = cz + (facing > 0 ? d / 2 + 0.06 : -d / 2 - 0.06);
    const doorX = cx + rnd(-w * 0.22, w * 0.22);
    pushBox(solid, doorX, 0, doorZ, 1.5, 2.4, 0.16, 0x2a2320);
    // step
    pushBox(solid, doorX, 0, doorZ + facing * 0.18, 2.1, 0.18, 0.9, 0xd6e3f2);

    // windows on the street side
    const facX = cx + (facing > 0 ? w / 2 + 0.06 : -w / 2 - 0.06);
    const cols = Math.max(2, Math.round(d / 2.6));
    const rows = Math.max(2, Math.floor((h - 3.2) / 2.6));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wz = cz - d / 2 + (d / cols) * (c + 0.5);
        const wy = 2.4 + r * 2.55;
        if (wy > h - 0.9) continue;
        _e.set(0, facing > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
        _q.setFromEuler(_e);
        _m.compose(_v.set(facX, wy, wz), _q, new THREE.Vector3(1, 1, 1));
        windows.push({ m: _m.clone(), warm: Math.random() < 0.62 ? rnd(0.72, 1.05) : 0 });
      }
    }

    // windows on the two ends of the block (so corners are not blind walls)
    const endCols = Math.max(2, Math.round(w / 3.0));
    const endRows = Math.max(2, Math.floor((h - 3.2) / 2.6));
    for (const dir of [-1, 1]) {
      const facZ = cz + dir * (d / 2 + 0.06);
      for (let r = 0; r < endRows; r++) {
        for (let c = 0; c < endCols; c++) {
          const wx = cx - w / 2 + (w / endCols) * (c + 0.5);
          const wy = 2.4 + r * 2.55;
          if (wy > h - 0.9) continue;
          _e.set(0, dir > 0 ? 0 : Math.PI, 0);
          _q.setFromEuler(_e);
          _m.compose(_v.set(wx, wy, facZ), _q, new THREE.Vector3(1, 1, 1));
          windows.push({ m: _m.clone(), warm: Math.random() < 0.45 ? rnd(0.45, 0.95) : 0 });
        }
      }
    }

    // floor bands
    for (let fy = 4.4; fy < h - 1.2; fy += 2.55) {
      pushBox(solid, cx, fy, cz, w + 0.16, 0.12, d + 0.16, 0xe6eff9);
    }

    // shop sign on some buildings
    if (opts.sign) {
      const tex = signTexture(opts.sign.text, opts.sign.hue);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: false });
      const sw = Math.min(d * 0.62, 5.4);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw * 0.31), mat);
      plane.position.set(facX + facing * 0.14, 2.9, cz);
      plane.rotation.y = facing > 0 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(plane);
      signs.push(plane);
      // small glow behind the sign
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softDot(), color: 0xffb45e, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      glow.scale.set(sw * 1.6, sw * 1.6, 1);
      glow.position.copy(plane.position).add(new THREE.Vector3(facing * 0.35, 0, 0));
      scene.add(glow);
    }

    colliders.push({
      minX: cx - w / 2 - 0.1, maxX: cx + w / 2 + 0.1,
      minZ: cz - d / 2 - 0.1, maxZ: cz + d / 2 + 0.1,
    });
  }

  const signList = [
    { text: 'CAFE', hue: '#ffb45e' },
    { text: 'ОТЕЛЬ', hue: '#ff9b6b' },
    { text: 'КИНО', hue: '#ffd27a' },
    { text: 'БАР', hue: '#ff8f8f' },
    { text: 'АПТЕКА', hue: '#9be8c4' },
  ];

  // места под загруженные здания держим свободными
  const reservedLeft = [{ z: 20, half: 17 }, { z: -100, half: 15 }];
  const reservedRight = [{ z: 70, half: 14 }, { z: -40, half: 13 }];
  const isReserved = (list, zc, halfD) => list.some((r) => Math.abs(zc - r.z) < r.half + halfD);

  // left row
  let z = -128;
  let i = 0;
  while (z < 128) {
    const d = rnd(11, 17);
    const w = rnd(9, 13);
    const h = rnd(7.5, 14);
    if (!isReserved(reservedLeft, z + d / 2, d / 2)) {
      addBuilding(-6.2 - w / 2 - rnd(1.6, 3.2), z + d / 2, w, d, h, 1,
        { sign: i % 2 === 0 ? signList[i % signList.length] : null });
    }
    z += d + rnd(2.5, 5);
    i++;
  }
  // right row
  z = -124;
  i = 0;
  while (z < 128) {
    const d = rnd(11, 18);
    const w = rnd(9, 14);
    const h = rnd(7, 15);
    if (!isReserved(reservedRight, z + d / 2, d / 2)) {
      addBuilding(6.2 + w / 2 + rnd(1.6, 3.2), z + d / 2, w, d, h, -1,
        { sign: i % 2 === 1 ? signList[i % signList.length] : null });
    }
    z += d + rnd(2, 5);
    i++;
  }
  // buildings along the cross streets
  addBuilding(-26, -8 - 6.5 - 3, 16, 12, 11, 1, { sign: { text: 'CALIFORNIA', hue: '#ffd27a' } });
  addBuilding(25, -8 - 6.5 - 3, 15, 12, 9.5, -1, { sign: { text: 'АПТЕКА', hue: '#9be8c4' } });
  addBuilding(-30, 52 + 6.5 + 3, 18, 13, 12, 1, { sign: { text: 'ОТЕЛЬ', hue: '#ff9b6b' } });
  addBuilding(28, 52 + 6.5 + 3, 16, 13, 10, -1, { sign: { text: 'БАР', hue: '#ff8f8f' } });
  addBuilding(-33, 52 - 6.5 - 3, 15, 12, 9, 1);
  addBuilding(31, -8 + 6.5 + 3, 15, 12, 10.5, -1, { sign: { text: 'КОФЕ', hue: '#ffb45e' } });

  // church with bell tower (bell audio anchor)
  const churchX = -20, churchZ = -62;
  pushBox(solid, churchX, 0, churchZ, 13, 12, 14, 0x6b6a72);
  pushBox(solid, churchX, 12, churchZ, 13.4, 0.3, 14.4, PALETTE.roofSnow);
  pushCylinder(solid, churchX, 12, churchZ, 0.1, 4.2, 7, 0x5a5866, 8);
  pushCylinder(solid, churchX, 19, churchZ, 0.05, 0.5, 2.6, 0x3c3a45, 6);
  colliders.push({ minX: churchX - 6.6, maxX: churchX + 6.6, minZ: churchZ - 7.1, maxZ: churchZ + 7.1 });
  const bellPos = new THREE.Vector3(churchX, 17, churchZ);

  /* ---------------- street lamps ---------------- */
  const lampZs = [];
  for (let lz = -132; lz <= 132; lz += 16) lampZs.push(lz);
  for (const lz of lampZs) {
    for (const side of [-1, 1]) {
      const lx = side * 6.4;
      pushCylinder(solid, lx, 0, lz, 0.09, 0.13, 3.9, PALETTE.metal, 6);
      pushCylinder(solid, lx, 3.85, lz, 0.3, 0.22, 0.42, PALETTE.metal, 8);
      pushCylinder(solid, lx, 3.6, lz, 0.14, 0.14, 0.3, 0x3a4050, 6);
      // snow cap
      pushCylinder(solid, lx, 4.2, lz, 0.22, 0.3, 0.1, PALETTE.roofSnow, 8);
      const globeMat = new THREE.MeshBasicMaterial({ color: 0xffe0a8 });
      globeMats.push(globeMat);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), globeMat);
      globe.position.set(lx, 3.72, lz);
      scene.add(globe);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softDot(), color: 0xffc07a, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      halo.scale.setScalar(1.9);
      halo.position.set(lx, 3.72, lz);
      scene.add(halo);
      glowSprites.push(halo);
      lampGlowMats.push(halo.material);
      lamps.push({ x: lx, z: lz, y: 3.72 });
      colliders.push({ minX: lx - 0.2, maxX: lx + 0.2, minZ: lz - 0.2, maxZ: lz + 0.2 });
    }
  }

  /* ---------------- pines (instanced) ---------------- */
  const pineGeo = mergeGeometries([
    (() => { const g = new THREE.ConeGeometry(1, 2.2, 7); g.translate(0, 1.1, 0); return g; })(),
    (() => { const g = new THREE.ConeGeometry(0.78, 1.9, 7); g.translate(0, 2.2, 0); return g; })(),
    (() => { const g = new THREE.ConeGeometry(0.52, 1.6, 7); g.translate(0, 3.2, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.12, 0.16, 1.0, 5); g.translate(0, 0.5, 0); return g; })(),
  ]);
  {
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x2c4438, roughness: 0.95, flatShading: true });
    const count = 92;
    const inst = new THREE.InstancedMesh(pineGeo, pineMat, count);
    const snowInst = new THREE.InstancedMesh(pineGeo, new THREE.MeshStandardMaterial({ color: 0xeaf3ff, roughness: 0.9, flatShading: true }), count);
    let n = 0;
    while (n < count) {
      const ang = rnd(0, Math.PI * 2);
      const rad = rnd(24, 95);
      const x = Math.cos(ang) * rad * 1.5;
      const zz = Math.sin(ang) * rad * 1.25;
      // keep the streets clear
      if (Math.abs(x) < 14 && Math.abs(zz) < 140) continue;
      if (Math.abs(zz - 52) < 14 && Math.abs(x) < 70) continue;
      if (Math.abs(zz + 8) < 14 && Math.abs(x) < 70) continue;
      const s = rnd(0.8, 1.5);
      _m.compose(_v.set(x, 0, zz), _q.setFromEuler(_e.set(0, rnd(0, 6.28), 0)), new THREE.Vector3(s, s * rnd(0.9, 1.2), s));
      inst.setMatrixAt(n, _m);
      _m.compose(_v.set(x, rnd(1.1, 2.4) * s, zz), _q, new THREE.Vector3(s * 0.92, s * 0.5, s * 0.92));
      snowInst.setMatrixAt(n, _m);
      n++;
    }
    inst.instanceMatrix.needsUpdate = true;
    snowInst.instanceMatrix.needsUpdate = true;
    scene.add(inst, snowInst);
  }

  /* ---------------- snowy palms (California touch) ---------------- */
  const palmGroup = new THREE.Group();
  for (let p = 0; p < 12; p++) {
    const x = p % 2 === 0 ? rnd(-9.5, -8) : rnd(8, 9.6);
    const zz = rnd(-124, 124);
    if (Math.abs(zz + 8) < 9 || Math.abs(zz - 52) < 9) continue;
    const h = rnd(4.5, 7);
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.24, h, 6),
      new THREE.MeshStandardMaterial({ color: 0x5b4a3a, roughness: 1, flatShading: true })
    );
    trunk.position.set(x, h / 2, zz);
    trunk.rotation.z = rnd(-0.06, 0.06);
    palmGroup.add(trunk);
    for (let f = 0; f < 7; f++) {
      const ang = (f / 7) * Math.PI * 2 + rnd(-0.2, 0.2);
      const frond = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 2.5, 4),
        new THREE.MeshStandardMaterial({ color: 0x3f5a49, roughness: 1, flatShading: true })
      );
      frond.position.set(x + Math.cos(ang) * 0.85, h - 0.25 + Math.sin(ang * 2) * 0.12, zz + Math.sin(ang) * 0.85);
      frond.rotation.set(Math.PI / 2 - 0.5, -ang, 0.5);
      palmGroup.add(frond);
      const snowFrond = new THREE.Mesh(
        new THREE.ConeGeometry(0.2, 2.0, 4),
        new THREE.MeshStandardMaterial({ color: 0xecf4ff, roughness: 0.9, flatShading: true })
      );
      snowFrond.position.copy(frond.position).add(new THREE.Vector3(0, 0.1, 0));
      snowFrond.rotation.copy(frond.rotation);
      palmGroup.add(snowFrond);
    }
    colliders.push({ minX: x - 0.35, maxX: x + 0.35, minZ: zz - 0.35, maxZ: zz + 0.35 });
  }
  scene.add(palmGroup);

  /* ---------------- props: benches, fences, hydrants, car ---------------- */
  for (const bz of [-34, -14, 6, 30, 48]) {
    const bx = bz % 2 === 0 ? 5.6 : -5.6;
    pushBox(solid, bx, 0, bz, 1.9, 0.12, 0.62, PALETTE.wood);
    pushBox(solid, bx, 0.45, bz - 0.26, 1.9, 0.5, 0.12, PALETTE.wood);
    pushBox(solid, bx - 0.8, 0, bz, 0.12, 0.45, 0.6, PALETTE.metal);
    pushBox(solid, bx + 0.8, 0, bz, 0.12, 0.45, 0.6, PALETTE.metal);
    pushBox(solid, bx, 0.55, bz, 1.8, 0.05, 0.6, PALETTE.roofSnow);
    colliders.push({ minX: bx - 1, maxX: bx + 1, minZ: bz - 0.4, maxZ: bz + 0.4 });
  }

  // parked 1940s sedan
  {
    const cx = 5.2, cz = -20;
    pushBox(solid, cx, 0.35, cz, 1.75, 0.62, 4.1, 0x3c4a58);
    pushBox(solid, cx, 0.97, cz - 0.2, 1.55, 0.62, 2.0, 0x2f3b47);
    pushBox(solid, cx, 1.59, cz - 0.2, 1.5, 0.08, 1.9, PALETTE.roofSnow);
    pushBox(solid, cx, 0.3, cz + 2.02, 1.5, 0.3, 0.14, 0x9aa7b6);
    for (const wx of [-0.8, 0.8]) for (const wz of [-1.35, 1.35]) {
      pushCylinder(solid, cx + wx, 0.12, cz + wz, 0.34, 0.34, 0.22, 0x1a1d22, 10);
    }
    colliders.push({ minX: cx - 1.1, maxX: cx + 1.1, minZ: cz - 2.2, maxZ: cz + 2.2 });
  }

  // sidewalks, curbs and shovelled snow along them
  for (const side of [-1, 1]) {
    pushBox(solid, side * 5.9, 0, 0, 2.9, 0.14, 300, 0xdfe9f6);
    pushBox(solid, side * 4.55, 0, 0, 0.24, 0.19, 300, 0xc4d2e3);
    pushBox(solid, side * 5.9, 0, -8, 62, 0.14, 2.9, 0xdfe9f6);
    pushBox(solid, side * 5.9, 0, 52, 62, 0.14, 2.9, 0xdfe9f6);
  }
  for (let zz = -146; zz < 148; zz += 7) {
    for (const side of [-1, 1]) {
      pushBox(solid, side * 4.85, 0, zz + rnd(-0.8, 0.8), 0.95, rnd(0.24, 0.46), rnd(3.0, 5.2), 0xeef5ff, rnd(-0.12, 0.12));
    }
  }
  // crosswalk stripes at both intersections
  for (let s = -3; s <= 3; s++) {
    for (const cz of [-8, 52]) {
      pushBox(solid, s * 1.15, 0, cz + 4.6, 0.55, 0.04, 2.4, 0xd9e5f4);
      pushBox(solid, s * 1.15, 0, cz - 4.6, 0.55, 0.04, 2.4, 0xd9e5f4);
    }
  }

  // merge everything static into one mesh
  const merged = mergeGeometries(solid, false);
  merged.computeVertexNormals();
  const town = new THREE.Mesh(
    merged,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02 })
  );
  town.frustumCulled = false;
  scene.add(town);

  /* ---------------- windows (single draw call) ---------------- */
  const winGeo = new THREE.PlaneGeometry(1.15, 1.5);
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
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
      col.setRGB(1.18 * w.warm, 0.88 * w.warm, 0.52 * w.warm);
    } else {
      col.setRGB(0.14, 0.18, 0.26);
    }
    winInst.setColorAt(idx, col);
  });
  winInst.instanceMatrix.needsUpdate = true;
  if (winInst.instanceColor) winInst.instanceColor.needsUpdate = true;
  frameInst.instanceMatrix.needsUpdate = true;
  scene.add(frameInst, winInst);

  /* ---------------- distant mountains ---------------- */
  const mountMat = new THREE.MeshStandardMaterial({ color: 0x3d4f6d, roughness: 1, flatShading: true, fog: false });
  const mounts = new THREE.Group();
  for (let m = 0; m < 30; m++) {
    const ang = (m / 30) * Math.PI * 2 + rnd(-0.07, 0.07);
    const rad = rnd(330, 430);
    const h = rnd(26, 54);
    const baseR = rnd(95, 160);
    const peak = new THREE.Mesh(new THREE.ConeGeometry(baseR, h, 5), mountMat);
    peak.position.set(Math.cos(ang) * rad, h / 2 - 16, Math.sin(ang) * rad);
    peak.rotation.y = rnd(0, 3);
    peak.scale.z = rnd(0.7, 1.3);
    mounts.add(peak);
  }
  scene.add(mounts);

  /* ---------------- snowfall ---------------- */
  const SNOW_COUNT = 1400;
  const snowPos = new Float32Array(SNOW_COUNT * 3);
  const snowVel = new Float32Array(SNOW_COUNT);
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPos[i * 3] = rnd(-32, 32);
    snowPos[i * 3 + 1] = rnd(0, 26);
    snowPos[i * 3 + 2] = rnd(-32, 32);
    snowVel[i] = rnd(0.5, 1.5);
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    map: softDot(), color: 0xffffff, size: 0.17, transparent: true, opacity: 0.95,
    depthWrite: false, sizeAttenuation: true,
  });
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
  const snowfall = new THREE.Points(snowGeo, snowMat);
  snowfall.frustumCulled = false;
  scene.add(snowfall);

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
    const cage = new THREE.Mesh(
      new THREE.BoxGeometry(0.29, 0.38, 0.29),
      new THREE.MeshStandardMaterial({ color: 0x2b2a2e, roughness: 0.8, metalness: 0.2, wireframe: true })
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
    mark.scale.setScalar(0.32);
    mark.position.y = 2.0;
    group.add(mark);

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
  const lampBase = new THREE.Color(0xffc07a);
  const globeBase = new THREE.Color(0xffe0a8);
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
    moon.intensity = curTime.sunI;
    winMat.color.copy(winMat.userData.baseColor).multiplyScalar(curTime.win);
    mountMat.color.copy(curTime.mount);
    snowMat.color.copy(curTime.snow);
    starMat.opacity = curTime.stars * 0.9;
    const g = 0.55 + 0.45 * Math.min(1.3, curTime.lamp);
    for (const m of globeMats) m.color.copy(globeBase).multiplyScalar(Math.min(1.4, g));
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

  /* ---------------- landmark buildings (CC0, grab3d) ---------------- */
  const LANDMARKS = [
    { file: 'assets/models/buildings/museum-light.glb', z: 20, side: 1, height: 12.5, rotY: Math.PI / 2 },
    { file: 'assets/models/buildings/cinema-light.glb', z: -100, side: 1, height: 13, rotY: Math.PI / 2 },
    { file: 'assets/models/buildings/bank-light.glb', z: 70, side: -1, height: 12, rotY: -Math.PI / 2 },
    { file: 'assets/models/buildings/city-block-filler-light.glb', z: -40, side: -1, height: 13, rotY: -Math.PI / 2 },
  ];
  const FACADE_X = 6.4;

  const gltfLoader = new GLTFLoader();
  const ready = Promise.all(LANDMARKS.map((spec) => new Promise((resolve) => {
    gltfLoader.load(spec.file, (gltf) => {
      const root = gltf.scene;
      const wrap = new THREE.Group();
      wrap.add(root);
      wrap.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const s = spec.height / size.y;
      root.scale.setScalar(s);
      root.position.set(-center.x * s, -box.min.y * s, -center.z * s);
      wrap.rotation.y = spec.rotY;
      wrap.position.set(0, 0, spec.z);
      wrap.updateMatrixWorld(true);
      root.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false;
          if (o.material) o.material.roughness = Math.min(1, (o.material.roughness ?? 1));
        }
      });
      scene.add(wrap);
      // ставим фасадом к улице
      const b0 = new THREE.Box3().setFromObject(wrap);
      wrap.position.x = spec.side > 0
        ? -FACADE_X - b0.max.x
        : FACADE_X - b0.min.x;
      wrap.updateMatrixWorld(true);
      // снежная шапка на крыше
      const b = new THREE.Box3().setFromObject(wrap);
      const bs = b.getSize(new THREE.Vector3());
      const snowCap = new THREE.Mesh(
        new THREE.BoxGeometry(bs.x * 0.94, 0.35, bs.z * 0.94),
        new THREE.MeshStandardMaterial({ color: 0xf2f7ff, roughness: 0.95 })
      );
      snowCap.position.set(b.getCenter(new THREE.Vector3()).x, b.max.y + 0.1, b.getCenter(new THREE.Vector3()).z);
      scene.add(snowCap);
      colliders.push({ minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z });
      resolve(true);
    }, undefined, (err) => {
      console.warn('landmark failed', spec.file, err);
      resolve(false);
    });
  })));

  /* ---------------- update ---------------- */
  const _camTmp = new THREE.Vector3();

  function update(dt, t, camera, player) {
    // snowfall around the camera
    const arr = snowGeo.attributes.position.array;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const iy = i * 3 + 1;
      arr[iy] -= snowVel[i] * dt * 0.9;
      arr[i * 3] += Math.sin(t * 0.5 + i) * dt * 0.28 - dt * 0.25;
      arr[i * 3 + 2] += Math.cos(t * 0.34 + i * 0.7) * dt * 0.18;
      if (arr[iy] < 0) {
        arr[iy] = 26;
        arr[i * 3] = camera.position.x + rnd(-30, 30);
        arr[i * 3 + 2] = camera.position.z + rnd(-30, 30);
      }
    }
    snowGeo.attributes.position.needsUpdate = true;
    sky.position.copy(camera.position);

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
    const lampPower = Math.min(1.5, curTime.lamp) * 24;
    if (bestA) {
      lampLightA.position.set(bestA.x, bestA.y - 0.2, bestA.z);
      lampLightA.intensity = lampPower;
    }
    if (bestB) {
      lampLightB.position.set(bestB.x, bestB.y - 0.2, bestB.z);
      lampLightB.intensity = lampPower * 0.8;
    }

    const lampK = Math.min(1, curTime.lamp);
    for (let i = 0; i < glowSprites.length; i++) {
      glowSprites[i].material.opacity = Math.min(1, (0.52 + Math.sin(t * 2.7 + i * 1.7) * 0.05) * Math.max(0.4, lampK));
      glowSprites[i].material.color.copy(lampBase);
    }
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
    lampLights,
    setTime,
    getTime: () => timeName,
    ready,
  };
}
