import * as THREE from './vendor/three.module.min.js';
import { products } from './models.js?v=8169a51c486d';

function studioLight(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x6c6f72);
  const panels = [
    { color: [3.9, 4.0, 4.1], position: [-4.5, 5.5, 3], size: [6.5, 4.5] },
    { color: [1.35, 1.43, 1.53], position: [4, 0.8, 4.5], size: [3, 6] },
    { color: [2.1, 2.15, 2.18], position: [1.5, 4.2, -5], size: [6, 2.2] },
    { color: [0.76, 0.75, 0.72], position: [-1, -4, 1], size: [9, 9] },
  ];
  for (const panel of panels) {
    const source = new THREE.Mesh(new THREE.PlaneGeometry(...panel.size), new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(...panel.color),
    }));
    source.position.set(...panel.position);
    source.lookAt(0, 0, 0);
    room.add(source);
  }

  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromScene(room, 0.033, 0.1, 25);
  generator.dispose();
  room.traverse((object) => {
    object.geometry?.dispose();
    object.material?.dispose();
  });
  return environment;
}

function contactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 1, 64, 64, 63);
  gradient.addColorStop(0, 'rgba(29,33,24,.46)');
  gradient.addColorStop(0.5, 'rgba(29,33,24,.29)');
  gradient.addColorStop(1, 'rgba(29,33,24,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.045;
  return shadow;
}

export function createViewer(canvas, { preserveDrawingBuffer = true, onContextLost = () => {} } = {}) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer });
  if (!context) return null;

  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  let environment = studioLight(renderer);
  scene.environment = environment.texture;
  scene.add(new THREE.HemisphereLight(0xf7f4ee, 0x797b7c, 1.45));
  const key = new THREE.DirectionalLight(0xfff9f1, 2.3);
  key.position.set(-3.4, 6.0, 4.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdbe5ee, 0.43);
  fill.position.set(4, 3, 1);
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
      shadow.scale.set(...current.shadow, 1);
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
