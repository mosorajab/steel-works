const guideLinks = [...document.querySelectorAll('.guide-links a')];
const rooms = [...document.querySelectorAll('.room[data-exhibit]')].map((element) => ({
  element,
  guideLink: guideLinks.find((link) => link.hash === '#' + element.id),
  art: element.querySelector('.room-art'),
  mount: element.querySelector('.room-model'),
  open: element.querySelector('.enable-model'),
  controls: element.querySelector('.model-controls'),
  status: element.querySelector('.model-status'),
}));

const canvas = document.createElement('canvas');
canvas.className = 'room-canvas';
canvas.setAttribute('aria-hidden', 'true');

let currentRoom;
let modelSession;
let viewer;
let viewerPromise;
let contextLost = false;
let pointer;
let scrollFrame = 0;

function resizeModel() {
  if (!modelSession || modelSession.room.element.dataset.modelState !== 'interactive') return;
  const { mount } = modelSession.room;
  viewer.resize(mount.clientWidth, mount.clientHeight);
  viewer.drawFrame();
}

const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(resizeModel) : null;
if (!resizeObserver) window.addEventListener('resize', resizeModel);

function stopDragging() {
  const id = pointer?.id;
  pointer = undefined;
  canvas.classList.remove('is-dragging');
  if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
}

function closeModel({ restoreFocus = false, message = '' } = {}) {
  if (!modelSession) return;
  const { room } = modelSession;
  const controlsHadFocus = room.controls.contains(document.activeElement);
  modelSession = undefined;

  stopDragging();
  resizeObserver?.disconnect();
  viewer?.setVisible(false);
  canvas.remove();

  room.element.dataset.modelState = 'still';
  room.open.hidden = false;
  room.controls.hidden = true;
  room.status.textContent = message;
  if (restoreFocus || controlsHadFocus) room.open.focus({ preventScroll: true });
}

function getViewer() {
  viewerPromise ??= import('./viewer.js')
    .then(({ createViewer }) => {
      viewer = createViewer(canvas, {
        onContextLost(lost) {
          contextLost = lost;
          if (lost) closeModel({ message: '3D was interrupted. The still view is available.' });
        },
      });
      return viewer;
    })
    .catch((error) => {
      viewerPromise = undefined;
      throw error;
    });
  return viewerPromise;
}

async function openModel(room) {
  if (modelSession?.room === room) return;
  closeModel();
  const session = { room };
  modelSession = session;
  room.element.dataset.modelState = 'loading';
  room.status.textContent = 'Loading 3D view…';

  try {
    const ready = await getViewer();
    if (modelSession !== session) return;
    if (!ready || contextLost) {
      closeModel({ message: '3D is unavailable. The still view is available.' });
      return;
    }

    const openHadFocus = document.activeElement === room.open;
    room.mount.append(canvas);
    room.element.dataset.modelState = 'interactive';
    ready.show(room.element.dataset.exhibit);
    ready.setVisible(true);
    resizeModel();
    resizeObserver?.observe(room.mount);

    room.controls.hidden = false;
    room.open.hidden = true;
    room.status.textContent = 'Drag to rotate or use the rotation controls.';
    if (openHadFocus) room.controls.querySelector('.rotate-left')?.focus({ preventScroll: true });
  } catch {
    if (modelSession === session) {
      closeModel({ message: '3D could not load. The still view is available.' });
    }
  }
}

for (const room of rooms) {
  room.element.dataset.modelState = 'still';
  room.open.hidden = false;
  room.open.addEventListener('click', () => openModel(room));
  room.controls.querySelector('.rotate-left').addEventListener('click', () => viewer?.rotate(-Math.PI / 6));
  room.controls.querySelector('.rotate-right').addEventListener('click', () => viewer?.rotate(Math.PI / 6));
  room.controls.querySelector('.reset-view').addEventListener('click', () => viewer?.reset());
  room.controls.querySelector('.close-model').addEventListener('click', () => closeModel({ restoreFocus: true }));
  room.controls.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeModel({ restoreFocus: true });
  });
}

canvas.addEventListener('pointerdown', (event) => {
  if (!modelSession || pointer || event.button !== 0) return;
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add('is-dragging');
});

canvas.addEventListener('pointermove', (event) => {
  if (pointer?.id !== event.pointerId) return;
  const dx = event.clientX - pointer.x;
  const dy = event.pointerType === 'touch' ? 0 : event.clientY - pointer.y;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  viewer.rotate(dx * 0.011, dy * 0.008, true);
});

canvas.addEventListener('lostpointercapture', stopDragging);

function updateWalkthrough() {
  scrollFrame = 0;
  const viewport = window.innerHeight;
  const readingLine = viewport * 0.46;
  const roomBounds = rooms.map((room) => ({ room, bounds: room.element.getBoundingClientRect() }));
  const activeArt = modelSession?.room.art.getBoundingClientRect();
  const nextRoom = roomBounds.find(({ bounds }) => bounds.top <= readingLine && bounds.bottom > readingLine)?.room;

  for (const { room, bounds } of roomBounds) {
    if (bounds.top < viewport * 0.84 && bounds.bottom > 0) room.element.classList.add('is-in-view');
  }

  if (nextRoom !== currentRoom) {
    currentRoom?.element.classList.remove('is-current');
    currentRoom?.guideLink?.removeAttribute('aria-current');
    nextRoom?.element.classList.add('is-current');
    nextRoom?.guideLink?.setAttribute('aria-current', 'location');
    currentRoom = nextRoom;
  }

  if (activeArt) {
    const visible = Math.min(activeArt.bottom, viewport) - Math.max(activeArt.top, 0);
    if (visible < Math.min(activeArt.height * 0.18, 100)) closeModel();
  }
}

function requestWalkthroughUpdate() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateWalkthrough);
}

document.documentElement.classList.add('gallery-enhanced');
window.addEventListener('scroll', requestWalkthroughUpdate, { passive: true });
window.addEventListener('resize', requestWalkthroughUpdate);
window.addEventListener('hashchange', requestWalkthroughUpdate);
window.addEventListener('pageshow', requestWalkthroughUpdate);
requestWalkthroughUpdate();
