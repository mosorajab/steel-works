import * as THREE from './vendor/three.module.min.js';
import { products } from './models.js?v=396f248bb611';

function proceduralTexture(size, sample) {
  const pixels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const u = (column + 0.5) * 2 / size - 1;
      const v = (row + 0.5) * 2 / size - 1;
      pixels.set(sample(u, v), (row * size + column) * 4);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function studioLight(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x60676c);

  // A soft edge on each source keeps long specular highlights continuous across bends.
  const diffusion = proceduralTexture(64, (x, y) => {
    const edge = Math.max(Math.abs(x), Math.abs(y));
    const intensity = (1 - THREE.MathUtils.smoothstep(edge, 0.35, 1)) * 255;
    return [255, 255, 255, intensity];
  });
  const panels = [
    // Oversized front softbox, ceiling bounce, narrow rim, side and floor cards.
    { color: [3.55, 3.59, 3.63], position: [-3.8, 5.9, 3.8], size: [8.2, 5.8] },
    { color: [1.78, 1.80, 1.83], position: [-0.4, 6.4, -1.2], size: [7.5, 5.6] },
    { color: [2.28, 2.37, 2.48], position: [2.9, 3.7, -5.2], size: [6.0, 1.7] },
    { color: [0.96, 1.0, 1.03], position: [5.3, 0.5, 3.7], size: [4.8, 6.3] },
    { color: [0.65, 0.65, 0.64], position: [-1, -4.6, 0.5], size: [10, 9] },
  ];
  for (const panel of panels) {
    const source = new THREE.Mesh(new THREE.PlaneGeometry(...panel.size), new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(...panel.color),
      map: diffusion,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }));
    source.position.set(...panel.position);
    source.lookAt(0, 0.4, 0);
    room.add(source);
  }

  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromScene(room, 0.025, 0.1, 25);
  generator.dispose();
  room.traverse((object) => {
    object.geometry?.dispose();
    object.material?.dispose();
  });
  diffusion.dispose();
  return environment;
}

function contactShadow() {
  const mask = proceduralTexture(128, (x, y) => {
    const near = 0.34 * Math.exp(-1.5 * ((x / 0.62) ** 4 + (y / 0.39) ** 4));
    const spread = 0.15 * Math.exp(-2.7 * (((x - 0.09) / 0.82) ** 2 + ((y + 0.13) / 0.73) ** 2));
    const softEdge = 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(y)), 0.73, 1);
    return [255, 255, 255, (near + spread) * softEdge * 255];
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
    color: 0x202b32,
    map: mask,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.027;
  return shadow;
}

export function createViewer(canvas, { preserveDrawingBuffer = true, onContextLost = () => {} } = {}) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer });
  if (!context) return null;

  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  let environment = studioLight(renderer);
  scene.environment = environment.texture;
  scene.add(new THREE.HemisphereLight(0xf3f5f7, 0x777b7e, 1.12));
  const key = new THREE.DirectionalLight(0xfffbf6, 1.6);
  key.position.set(-3.8, 5.9, 3.8);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xe3ecf5, 0.36);
  fill.position.set(5.3, 0.5, 3.7);
  scene.add(fill);

  const pivot = new THREE.Group();
  const shadow = contactShadow();
  pivot.add(shadow);
  scene.add(pivot);

  const distance = 9;
  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 36);
  const models = new Map();
  const focus = new THREE.Vector3();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let active;
  let current;
  let yaw = 0;
  let pitch = 0;
  let targetYaw = 0;
  let targetPitch = 0;
  let frame = 0;
  let width = 1;
  let height = 1;
  let visible = true;
  let lost = false;

  function draw() {
    const aspect = width / height;
    const viewHeight = Math.max(current.width / aspect, 3.5);
    camera.aspect = aspect;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(viewHeight / (2 * distance)));
    camera.updateProjectionMatrix();

    pivot.rotation.y = yaw;
    camera.position.set(0, focus.y + Math.sin(pitch) * distance, Math.cos(pitch) * distance);
    camera.lookAt(focus);
    renderer.render(scene, camera);
  }

  function step() {
    frame = 0;
    if (!visible || !current || lost) return;

    const remaining = Math.abs(targetYaw - yaw) + Math.abs(targetPitch - pitch);
    const blend = remaining < 0.002 || reduced.matches ? 1 : 0.16;
    yaw += (targetYaw - yaw) * blend;
    pitch += (targetPitch - pitch) * blend;
    draw();
    if (blend !== 1) frame = requestAnimationFrame(step);
  }

  function schedule() {
    if (visible && !lost && !frame) frame = requestAnimationFrame(step);
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(frame);
    frame = 0;
    onContextLost(true);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    environment.dispose();
    environment = studioLight(renderer);
    scene.environment = environment.texture;
    lost = false;
    onContextLost(false);
    schedule();
  });

  return {
    show(name, { animate = true } = {}) {
      current = products[name];
      if (active) pivot.remove(active);
      if (!models.has(name)) {
        const model = current.build();
        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        model.position.set(-center.x, -box.min.y, -center.z);
        models.set(name, { model, height: box.max.y - box.min.y });
      }
      const entry = models.get(name);
      active = entry.model;
      pivot.add(active);
      focus.set(0, entry.height * (current.focusHeight ?? 0.48), 0);
      const [shadowWidth, shadowDepth] = current.shadow;
      shadow.scale.set(shadowWidth * 1.28, shadowDepth * 1.6, 1);
      shadow.visible = name !== 'planner';
      targetYaw = current.yaw;
      targetPitch = current.pitch;
      yaw = targetYaw + (animate && !reduced.matches ? 0.38 : 0);
      pitch = targetPitch;
      schedule();
    },
    resize(nextWidth, nextHeight) {
      const fittedWidth = Math.max(1, nextWidth);
      const fittedHeight = Math.max(1, nextHeight);
      if (width === fittedWidth && height === fittedHeight) return;
      width = fittedWidth;
      height = fittedHeight;
      renderer.setSize(width, height, false);
      schedule();
    },
    setVisible(nextVisible) {
      visible = nextVisible;
      if (visible) schedule();
    },
    rotate(deltaYaw, deltaPitch = 0, immediate = false) {
      targetYaw += deltaYaw;
      targetPitch = THREE.MathUtils.clamp(targetPitch + deltaPitch, -0.36, 1.04);
      if (immediate) {
        yaw = targetYaw;
        pitch = targetPitch;
      }
      schedule();
    },
    reset() {
      const turn = Math.PI * 2;
      const offset = THREE.MathUtils.euclideanModulo(yaw - current.yaw + Math.PI, turn) - Math.PI;
      yaw = current.yaw + offset;
      targetYaw = current.yaw;
      targetPitch = current.pitch;
      schedule();
    },
    drawFrame() {
      if (current && !lost) draw();
    },
  };
}
