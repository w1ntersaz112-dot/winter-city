const fs = require('fs');
const path = require('path');

for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f);
  if (b.toString('ascii', 0, 4) !== 'glTF') { console.log(path.basename(f), 'not glb'); continue; }
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.toString('utf8', 20, 20 + jl));
  let tris = 0;
  for (const m of j.meshes || []) for (const p of m.primitives || []) {
    const acc = j.accessors[p.indices];
    tris += acc ? acc.count / 3 : 0;
  }
  // bounding box from POSITION accessors (local space, good enough for a rough idea)
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const m of j.meshes || []) for (const p of m.primitives || []) {
    const a = j.accessors[p.attributes.POSITION];
    if (a && a.min && a.max) {
      for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], a.min[i]); max[i] = Math.max(max[i], a.max[i]); }
    }
  }
  console.log(
    path.basename(f).padEnd(26),
    'kb', String(Math.round(b.length / 1024)).padStart(5),
    'tris', String(Math.round(tris)).padStart(5),
    'meshes', (j.meshes || []).length,
    'mats', (j.materials || []).length,
    'tex', (j.textures || []).length,
    'size', min.map((v, i) => (max[i] - v).toFixed(1)).join('x'),
    'nodes', (j.nodes || []).length
  );
}
