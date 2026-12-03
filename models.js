import * as THREE from './vendor/three.module.min.js';

const steel = new THREE.MeshStandardMaterial({
  color: 0xacafb1,
  roughness: 0.43,
  metalness: 0.91,
  envMapIntensity: 1.22,
});
const trim = new THREE.MeshStandardMaterial({
  color: 0xc0c3c5,
  roughness: 0.40,
  metalness: 0.86,
  envMapIntensity: 1.13,
});
const thickness = 0.038;

function texture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  return result;
}

function rawSteel() {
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

function tray() {
  const halfWidth = 2.21;
  const halfDepth = 1.11;
  const gauge = 0.029;
  const radius = 0.145;
  const bend = Math.PI / 4;
  const wall = 0.42;
  const baseY = gauge / 2;

  const profile = Array.from({ length: 13 }, (_, index) => {
    const angle = index * bend / 12;
    return { angle, rise: radius * (1 - Math.cos(angle)), run: radius * Math.sin(angle) };
  });
  const shoulder = profile.at(-1);
  const rim = {
    angle: bend,
    rise: shoulder.rise + Math.sin(bend) * wall,
    run: shoulder.run + Math.cos(bend) * wall,
  };
  profile.push(rim);

  const corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  const directions = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const positions = [];
  const normals = [];
  const indices = [];

  function vertex(point, [x, z], face, normal) {
    const index = positions.length / 3;
    const offset = face * gauge / 2;
    const run = point.run - offset * Math.sin(point.angle);
    positions.push(x * (halfWidth + run), baseY + point.rise + offset * Math.cos(point.angle), z * (halfDepth + run));
    normals.push(...normal);
    return index;
  }

  const top = corners.map((corner) => vertex(profile[0], corner, 1, [0, 1, 0]));
  const bottom = corners.map((corner) => vertex(profile[0], corner, -1, [0, -1, 0]));
  indices.push(top[0], top[1], top[2], top[0], top[2], top[3]);
  indices.push(bottom[0], bottom[2], bottom[1], bottom[0], bottom[3], bottom[2]);

  // Each neighboring side uses the same corner on every ring. Equal out-travel
  // along both axes forms the 45-degree miter without opening a notch.
  for (const [side, [x, z]] of directions.entries()) {
    const from = corners[side];
    const to = corners[(side + 1) % corners.length];
    for (const face of [1, -1]) {
      const first = positions.length / 3;
      for (const [index, point] of profile.entries()) {
        const inward = -face * Math.sin(point.angle);
        const normal = [x * inward, face * Math.cos(point.angle), z * inward];
        vertex(point, from, face, normal);
        vertex(point, to, face, normal);
        if (index === profile.length - 1) continue;
        const a = first + 2 * index;
        if (face === 1) indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        else indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const edgeNormal = [x * Math.cos(bend), Math.sin(bend), z * Math.cos(bend)];
    const a = vertex(rim, from, 1, edgeNormal);
    const b = vertex(rim, from, -1, edgeNormal);
    const c = vertex(rim, to, 1, edgeNormal);
    const d = vertex(rim, to, -1, edgeNormal);
    indices.push(a, b, c, b, d, c);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return new THREE.Mesh(geometry, rawSteel());
}

function incense() {
  const group = new THREE.Group();
  const width = 2.66;
  const gauge = 0.028;
  const crest = 0.68;
  const rearEdge = -0.33;
  const frontEdge = -0.17;
  const troughRear = -0.067;
  const troughFront = 0.012;
  const troughFloor = 0.185;
  const stickZ = (troughRear + troughFront) / 2;

  function ribbonPiece(start, segments) {
    const path = new THREE.CurvePath();
    let point = new THREE.Vector2(...start);
    for (const coords of segments) {
      const controls = coords.map(([z, y]) => new THREE.Vector2(z, y));
      const next = controls.at(-1);
      path.add(controls.length === 1
        ? new THREE.LineCurve(point, next)
        : new THREE.CubicBezierCurve(point, ...controls));
      point = next;
    }

    const points = path.getPoints(18);
    const positions = [];
    const normals = [];
    const indices = [];
    const section = [];
    const axis = new THREE.Vector3(1, 0, 0);

    function vertex(position, normal) {
      const index = positions.length / 3;
      positions.push(position.x, position.y, position.z);
      normals.push(normal.x, normal.y, normal.z);
      return index;
    }

    function edgeFace(a, b, c, d, normal) {
      const first = vertex(a, normal);
      vertex(b, normal);
      vertex(c, normal);
      vertex(d, normal);
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }

    for (const [index, sample] of points.entries()) {
      const previous = points[Math.max(0, index - 1)];
      const next = points[Math.min(points.length - 1, index + 1)];
      const tangent = sample.clone().sub(previous).normalize()
        .add(next.clone().sub(sample).normalize()).normalize();
      const up = new THREE.Vector3(0, tangent.x, -tangent.y);
      const base = new THREE.Vector3(-width / 2, sample.y, sample.x);
      const leftTop = base.clone().addScaledVector(up, gauge / 2);
      const rightTop = leftTop.clone().addScaledVector(axis, width);
      const leftBottom = base.addScaledVector(up, -gauge / 2);
      const rightBottom = leftBottom.clone().addScaledVector(axis, width);

      vertex(leftTop, up);
      vertex(rightTop, up);
      up.negate();
      vertex(leftBottom, up);
      vertex(rightBottom, up);
      section.push([leftTop, rightTop, leftBottom, rightBottom]);
    }

    const left = axis.clone().negate();
    for (let index = 0; index < points.length - 1; index += 1) {
      const a = 4 * index;
      const b = a + 4;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);

      const [lt, rt, lb, rb] = section[index];
      const [nextLt, nextRt, nextLb, nextRb] = section[index + 1];
      edgeFace(lt, lb, nextLb, nextLt, left);
      edgeFace(rt, nextRt, nextRb, rb, axis);
    }

    const [firstLt, firstRt, firstLb, firstRb] = section[0];
    edgeFace(firstLt, firstRt, firstRb, firstLb, new THREE.Vector3(0, 0, -1));
    const [lastLt, lastRt, lastLb, lastRb] = section.at(-1);
    edgeFace(lastLt, lastLb, lastRb, lastRt, new THREE.Vector3(0, 0, 1));

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(indices);
    return new THREE.Mesh(geometry, rawSteel());
  }

  // One sheet profile with a low rear foot and two tightly spaced crests.
  group.add(ribbonPiece([-1.39, 0.025], [
    [[-0.63, 0.025]],
    [[-0.47, 0.025], [-0.42, 0.10], [-0.42, 0.23]],
    [[-0.42, 0.59]],
    [[-0.42, 0.642], [-0.382, crest], [rearEdge, crest]],
    [[frontEdge, crest]],
    [[-0.124, crest], [-0.10, 0.648], [-0.10, 0.598]],
    [[-0.10, 0.265]],
    [[-0.10, 0.221], [-0.087, troughFloor], [troughRear, troughFloor]],
  ]));

  // The stick passes through the floor of the recessed middle fold.
  const piercedTrough = flatSheet([
    [-width / 2, troughRear], [width / 2, troughRear],
    [width / 2, troughFront], [-width / 2, troughFront],
  ], { holes: [[0, stickZ, 0.026]], depth: gauge, bevel: 0 });
  piercedTrough.rotation.x = Math.PI / 2;
  add(group, piercedTrough, 0, troughFloor, 0);

  group.add(ribbonPiece([troughFront, troughFloor], [
    [[0.032, troughFloor], [0.045, 0.221], [0.045, 0.265]],
    [[0.045, 0.492]],
    [[0.045, 0.539], [0.081, 0.573], [0.126, 0.573]],
    [[0.171, 0.573], [0.204, 0.54], [0.207, 0.49]],
    [[0.215, 0.299], [0.31, 0.025], [0.77, 0.025]],
    [[2.17, 0.025]],
  ]));

  const start = troughFloor - 0.035;
  const finish = start + 2.19;
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.021, finish - start, 12),
    new THREE.MeshStandardMaterial({ color: 0x5b3d2c, roughness: 0.97 }),
  );
  add(group, stick, 0, (start + finish) / 2, stickZ);
  add(group, new THREE.Mesh(
    new THREE.SphereGeometry(0.019, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0x8c4b39, roughness: 0.91 }),
  ), 0, finish, stickZ);

  return group;
}

function magazineStandGeometry(depth, gauge) {
  const path = new THREE.Path();
  path.moveTo(-0.11, 0.99);
  path.lineTo(-1.229, 1.575);
  path.quadraticCurveTo(-1.47, 1.701, -1.47, 1.43);
  path.lineTo(-1.47, 0.24);
  path.quadraticCurveTo(-1.47, 0.028, -1.26, 0.028);
  path.lineTo(1.26, 0.028);
  path.quadraticCurveTo(1.47, 0.028, 1.47, 0.24);
  path.lineTo(1.47, 1.43);
  path.quadraticCurveTo(1.47, 1.701, 1.229, 1.575);
  path.lineTo(0.11, 0.99);

  const profile = path.getPoints(24);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const directions = profile.map((point, index) => {
    const before = point.clone().sub(profile[Math.max(0, index - 1)]).normalize();
    const after = profile[Math.min(index + 1, profile.length - 1)].clone().sub(point).normalize();
    return before.add(after).normalize();
  });
  const lengths = [0];
  for (let index = 1; index < profile.length; index += 1) {
    lengths.push(lengths[index - 1] + profile[index].distanceTo(profile[index - 1]));
  }

  function vertex(index, face, depthSide, normal, u, v) {
    const point = profile[index];
    const direction = directions[index];
    const offset = face * gauge / 2;
    const vertexIndex = positions.length / 3;
    positions.push(point.x - direction.y * offset, point.y + direction.x * offset, depthSide * depth / 2);
    normals.push(...normal);
    uvs.push(u, v);
    return vertexIndex;
  }

  function quad(a, b, c, d, reversed = false) {
    if (reversed) indices.push(a, c, b, b, c, d);
    else indices.push(a, b, c, b, d, c);
  }

  for (const face of [1, -1]) {
    const first = positions.length / 3;
    for (const [index, direction] of directions.entries()) {
      const normal = [-direction.y * face, direction.x * face, 0];
      vertex(index, face, -1, normal, lengths[index] / depth, 0);
      vertex(index, face, 1, normal, lengths[index] / depth, 1);
      const a = first + index * 2;
      if (index + 1 < profile.length) quad(a, a + 1, a + 2, a + 3, face < 0);
    }
  }

  for (const edge of [-1, 1]) {
    const first = positions.length / 3;
    for (let index = 0; index < profile.length; index += 1) {
      const normal = [0, 0, edge];
      vertex(index, 1, edge, normal, lengths[index] / depth, 0);
      vertex(index, -1, edge, normal, lengths[index] / depth, gauge / depth);
      const a = first + index * 2;
      if (index + 1 < profile.length) quad(a, a + 1, a + 2, a + 3, edge < 0);
    }
  }

  for (const end of [0, profile.length - 1]) {
    const outward = end === 0 ? -1 : 1;
    const normal = [directions[end].x * outward, directions[end].y * outward, 0];
    const a = vertex(end, 1, -1, normal, 0, 0);
    const b = vertex(end, 1, 1, normal, 1, 0);
    const c = vertex(end, -1, -1, normal, 0, gauge / depth);
    const d = vertex(end, -1, 1, normal, 1, gauge / depth);
    quad(a, b, c, d, outward < 0);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function magazineSpreadPage(half) {
  return texture(256, (context, size) => {
    context.fillStyle = '#eae6dd';
    context.fillRect(0, 0, size, size);
    context.fillStyle = '#4a4c4a';
    context.fillRect(24, 26, half < 0 ? 58 : 37, 2);
    context.fillStyle = '#c9c8c0';
    context.fillRect(24, 42, 208, 128);
    const shade = context.createLinearGradient(40, 55, 210, 166);
    shade.addColorStop(0, '#3d403d');
    shade.addColorStop(0.46, '#989995');
    shade.addColorStop(1, '#e1dfd5');
    context.fillStyle = shade;
    context.beginPath();
    if (half < 0) {
      context.moveTo(38, 143);
      context.lineTo(126, 66);
      context.lineTo(219, 83);
      context.lineTo(166, 153);
    } else {
      context.moveTo(41, 68);
      context.lineTo(119, 86);
      context.lineTo(213, 59);
      context.lineTo(211, 148);
      context.lineTo(124, 157);
    }
    context.closePath();
    context.fill();
    context.fillStyle = '#65645e';
    for (let row = 0; row < 3; row += 1) {
      context.fillRect(25, 188 + row * 7, [151, 175, 117][row], 1);
    }
    context.fillRect(25, 231, 10, 1);
  });
}

function magazine() {
  const group = new THREE.Group();
  const standDepth = 1.59;
  group.add(new THREE.Mesh(magazineStandGeometry(standDepth, 0.043), rawSteel()));

  const pageDepth = 2.03;
  const spineY = 0.977;
  const slope = Math.atan(0.523);
  const leafLength = 2.20 / Math.cos(slope) - 0.020;

  const cover = new THREE.MeshStandardMaterial({ color: 0x555953, roughness: 0.88 });
  const paperEdge = new THREE.MeshStandardMaterial({
    roughness: 0.99,
    map: texture(64, (context, size) => {
      context.fillStyle = '#ded8cb';
      context.fillRect(0, 0, size, size);
      for (let row = 2; row < size; row += 5) {
        context.fillStyle = row % 3 === 0 ? '#d5cec0' : '#c6beb0';
        context.fillRect(0, row, size, 1);
      }
    }),
  });

  for (const half of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.rotation.z = half * slope;
    leaf.position.y = spineY;
    const center = half * (leafLength / 2 + 0.020);
    add(leaf, box(leafLength + 0.026, 0.018, pageDepth + 0.052, cover), center, 0, 0);
    const face = new THREE.MeshStandardMaterial({ map: magazineSpreadPage(half), roughness: 0.96 });
    const pages = [paperEdge, paperEdge, face, paperEdge, paperEdge, paperEdge];
    add(leaf, box(leafLength, 0.092, pageDepth, pages), center, 0.055, 0);
    group.add(leaf);
  }

  const binding = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, pageDepth + 0.026, 16), cover);
  binding.rotation.x = Math.PI / 2;
  add(group, binding, 0, spineY + 0.021, 0);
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
  tray: { build: tray, yaw: -0.55, pitch: 0.63, width: 6.72, shadow: [5.05, 2.8] },
  incense: { build: incense, yaw: -0.52, pitch: 0.39, width: 6.85, focusHeight: 0.34, shadow: [2.7, 3.65] },
  magazine: { build: magazine, yaw: -0.28, pitch: 0.17, width: 5.7, shadow: [3.55, 2.05] },
  planner: { build: planner, yaw: -0.28, pitch: 0.14, width: 5.6, shadow: [4.6, 1.3] },
};
