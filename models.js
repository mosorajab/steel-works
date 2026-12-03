import * as THREE from './vendor/three.module.min.js';

const trim = new THREE.MeshStandardMaterial({ color: 0x666962, roughness: 0.87, metalness: 0.28 });
const thickness = 0.052;

function texture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  return result;
}

function millFinish() {
  let seed = 241;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const map = texture(128, (context, size) => {
    context.fillStyle = '#b4b5b2';
    context.fillRect(0, 0, size, size);
    for (let index = 0; index < 185; index += 1) {
      const shade = random() > 0.5 ? 224 : 98;
      const x = random() * size;
      const y = random() * size;
      const radius = 2 + random() * 8;
      const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, `rgba(${shade},${shade},${shade},0.095)`);
      gradient.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
      context.fillStyle = gradient;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    const pixels = context.getImageData(0, 0, size, size);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const noise = Math.round((random() - 0.5) * 20);
      for (let channel = 0; channel < 3; channel += 1) pixels.data[i + channel] += noise;
    }
    context.putImageData(pixels, 0, 0);
  });

  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({
    color: 0x9a9b98,
    roughness: 0.79,
    metalness: 0.62,
    envMapIntensity: 0.95,
    map,
  });
}

let steel;
function rawSteel() {
  steel ??= millFinish();
  return steel;
}

function box(x, y, z, material = rawSteel()) {
  return new THREE.Mesh(new THREE.BoxGeometry(x, y, z), material);
}

function add(parent, mesh, x, y, z) {
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function flatSheet(points, { holes = [], depth = thickness, bevel = 0.009 } = {}) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  shape.closePath();
  for (const [x, y, radius] of holes) {
    const hole = new THREE.Path();
    hole.absarc(x, y, radius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 20,
  });
  geometry.translate(0, 0, bevel - depth / 2);
  return new THREE.Mesh(geometry, [rawSteel(), trim]);
}

function strip(points, width) {
  const curve = new THREE.CatmullRomCurve3(points.map(([z, y]) => new THREE.Vector3(0, y, z)));
  const divisions = 104;
  const positions = [];
  const uvs = [];
  const indices = [];
  const half = width / 2;

  for (let i = 0; i <= divisions; i += 1) {
    const t = i / divisions;
    const position = curve.getPoint(t);
    const tangent = curve.getTangent(t);
    const normal = new THREE.Vector3(0, tangent.z, -tangent.y);
    for (const side of [1, -1]) {
      const offset = normal.clone().multiplyScalar(side * thickness / 2);
      positions.push(-half, position.y + offset.y, position.z + offset.z);
      positions.push(half, position.y + offset.y, position.z + offset.z);
      uvs.push(0, t * 2, 0.7, t * 2);
    }
    if (i === divisions) continue;
    const a = i * 4;
    const b = a + 4;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
    indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
    indices.push(a, a + 2, b, b, a + 2, b + 2);
    indices.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);
  }

  const end = divisions * 4;
  indices.push(0, 1, 2, 1, 3, 2, end, end + 2, end + 1, end + 1, end + 2, end + 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, rawSteel());
}

function tray() {
  const group = new THREE.Group();
  const width = 4.15;
  const length = 2.65;
  const flange = 0.46;
  const fold = Math.PI / 2.55;
  add(group, box(width, thickness, length), 0, thickness / 2, 0);

  // The diagonal cuts are built into the flat outline of each flange.
  const edge = (span, offset, angle) => {
    const half = span / 2 - 0.008;
    const cut = 0.22;
    const side = flatSheet([
      [-half, 0], [half, 0], [half, flange - cut], [half - cut, flange],
      [-half + cut, flange], [-half, flange - cut],
    ], { bevel: 0.005 });
    side.rotation.x = Math.PI / 2 - fold;
    const bend = new THREE.Group();
    bend.rotation.y = angle;
    add(bend, side, 0, thickness / 2, offset);
    group.add(bend);
  };

  edge(width, length / 2, 0);
  edge(width, length / 2, Math.PI);
  edge(length, width / 2, Math.PI / 2);
  edge(length, width / 2, -Math.PI / 2);
  return group;
}

function incense() {
  const group = new THREE.Group();
  const width = 0.88;
  group.add(strip([
    [-1.92, 0.11], [-2.38, 0.11], [-2.57, 0.32], [-2.48, 0.62], [-2.19, 0.78],
    [-1.87, 0.58], [-1.57, 0.22], [-1.20, 0.14], [-0.86, 0.58], [-0.43, 0.93],
    [0.01, 0.53], [0.40, 0.13], [0.77, 0.15], [1.11, 0.52], [1.43, 0.66],
    [1.78, 0.34], [1.99, 0.22], [2.12, 0.27], [2.22, 0.31],
  ], width));

  const tip = flatSheet([
    [-width / 2, 0], [width / 2, 0], [width / 2, 0.53], [-width / 2, 0.53],
  ], { holes: [[0, 0.31, 0.076]], bevel: 0.004 });
  const angle = 1.19;
  tip.rotation.x = angle;
  add(group, tip, 0, 0.31, 2.22);

  const start = new THREE.Vector3(0, 0.31 + 0.31 * Math.cos(angle), 2.22 + 0.31 * Math.sin(angle));
  const finish = new THREE.Vector3(0, 2.04, 0.34);
  const rodLength = start.distanceTo(finish);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.026, rodLength, 9), new THREE.MeshStandardMaterial({
    color: 0x714f32,
    roughness: 0.99,
  }));
  rod.position.copy(start).lerp(finish, 0.5);
  rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), finish.clone().sub(start).normalize());
  group.add(rod);
  add(group, new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), new THREE.MeshStandardMaterial({
    color: 0x9b4c30,
    emissive: 0x7c2816,
    emissiveIntensity: 0.32,
    roughness: 1,
  })), finish.x, finish.y, finish.z);
  return group;
}

function magazineCover() {
  return texture(256, (context) => {
    context.fillStyle = '#eae2cd';
    context.fillRect(0, 0, 256, 256);
    context.fillStyle = '#384838';
    context.fillRect(20, 93, 216, 141);
    context.fillStyle = '#d4a55e';
    context.beginPath();
    context.arc(145, 154, 48, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#252821';
    context.font = '700 46px sans-serif';
    context.fillText('Form', 20, 54);
    context.fillRect(22, 66, 69, 2);
  });
}

function magazine() {
  const group = new THREE.Group();
  const width = 4.25;
  const wings = 1.97;
  const valley = 0.58;
  const halfDepth = 0.63;
  const silhouette = [
    [-width / 2, 0.06], [width / 2, 0.06], [width / 2, wings], [0, valley], [-width / 2, wings],
  ];

  add(group, box(width, thickness, halfDepth * 2), 0, thickness / 2, 0);
  for (const side of [-1, 1]) {
    add(group, flatSheet(silhouette), 0, 0, side * halfDepth);
    const end = box(thickness, 0.83, halfDepth * 2);
    add(group, end, side * width / 2, 0.44, 0);
  }

  const paper = new THREE.MeshStandardMaterial({ color: 0xdbd1b5, roughness: 0.96 });
  const backIssue = box(2.22, 2.58, 0.055, paper);
  backIssue.rotation.z = -0.12;
  add(group, backIssue, 0.25, 1.49, -0.17);

  const issue = box(2.32, 2.7, 0.07, paper);
  issue.material = Array(6).fill(paper);
  issue.material[4] = new THREE.MeshStandardMaterial({ map: magazineCover(), roughness: 0.95 });
  issue.rotation.z = 0.073;
  add(group, issue, -0.28, 1.44, 0.08);
  return group;
}

function plannerNote(label, color) {
  return texture(128, (context, size) => {
    context.fillStyle = color;
    context.fillRect(0, 0, size, size);
    context.fillStyle = '#33372b';
    context.font = '700 16px sans-serif';
    context.fillText(label, 15, 34);
    context.fillStyle = '#858672';
    context.fillRect(15, 46, 94, 2);
    context.fillRect(15, 61, 79, 2);
    context.fillRect(15, 76, 84, 2);
    context.fillRect(15, 91, 55, 2);
  });
}

function planner() {
  const group = new THREE.Group();
  add(group, flatSheet([
    [-2.15, -1.45], [2.15, -1.45], [2.15, 1.45], [-2.15, 1.45],
  ], { depth: 0.045 }), 0, 1.48, 0);

  const magnetMaterial = new THREE.MeshStandardMaterial({ color: 0x3e463a, metalness: 0.24, roughness: 0.85 });
  const notes = [
    { label: 'THIS WEEK', color: '#e8e0cb', x: -1.09, y: 1.99, tilt: 0.055, width: 1.16, height: 1.15 },
    { label: 'TO DO', color: '#dad29e', x: 0.43, y: 2.01, tilt: -0.07, width: 0.92, height: 0.98 },
    { label: 'LATER', color: '#e1c6b5', x: 1.16, y: 0.97, tilt: 0.11, width: 0.81, height: 0.8 },
  ];
  for (const entry of notes) {
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(entry.width, entry.height),
      new THREE.MeshStandardMaterial({ map: plannerNote(entry.label, entry.color), roughness: 1, side: THREE.DoubleSide }),
    );
    paper.rotation.z = entry.tilt;
    add(group, paper, entry.x, entry.y, 0.032);

    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.042, 22), magnetMaterial);
    pin.rotation.x = Math.PI / 2;
    add(group, pin, entry.x - Math.sin(entry.tilt) * entry.height * 0.43, entry.y + entry.height * 0.43, 0.063);
  }
  return group;
}

export const products = {
  tray: { build: tray, yaw: -0.55, pitch: 0.57, width: 5.6, shadow: [4.7, 3.2] },
  incense: { build: incense, yaw: 1.10, pitch: 0.31, width: 5.9, shadow: [1.9, 5.2] },
  magazine: { build: magazine, yaw: -0.42, pitch: 0.28, width: 5.5, shadow: [4.8, 2.0] },
  planner: { build: planner, yaw: -0.28, pitch: 0.14, width: 5.6, shadow: [4.6, 1.3] },
};
