const guideLinks = [...document.querySelectorAll('.guide-links a')];
const rooms = [...document.querySelectorAll('.room[data-exhibit]')].map((element) => ({
  element,
  stage: element.querySelector('.room-stage'),
  guideLink: guideLinks.find((link) => link.hash === '#' + element.id),
}));

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let currentRoom;
let scrollFrame = 0;

function smoothProgress(value) {
  const bounded = Math.max(0, Math.min(1, value));
  return bounded * bounded * (3 - 2 * bounded);
}

function updateWalkthrough() {
  scrollFrame = 0;
  const viewport = window.innerHeight;
  const readingLine = viewport * 0.46;
  const motion = !reducedMotion.matches;
  const bounds = rooms.map((room) => ({
    room,
    section: room.element.getBoundingClientRect(),
    stage: motion ? room.stage.getBoundingClientRect() : null,
  }));
  const nextRoom = bounds.find(({ section }) => section.top <= readingLine && section.bottom > readingLine)?.room;

  for (const { room, stage } of bounds) {
    const enter = stage ? smoothProgress((viewport * 0.98 - stage.top) / (viewport * 0.46)) : 1;
    const exit = stage ? smoothProgress((viewport * 0.54 - stage.bottom) / (viewport * 0.54)) : 0;
    const entryValue = enter.toFixed(3);
    const exitValue = exit.toFixed(3);
    if (entryValue !== room.entryValue) {
      room.element.style.setProperty('--scene-enter', entryValue);
      room.entryValue = entryValue;
    }
    if (exitValue !== room.exitValue) {
      room.element.style.setProperty('--scene-exit', exitValue);
      room.exitValue = exitValue;
    }
  }

  if (nextRoom === currentRoom) return;
  currentRoom?.element.classList.remove('is-current');
  currentRoom?.guideLink?.removeAttribute('aria-current');
  nextRoom?.element.classList.add('is-current');
  nextRoom?.guideLink?.setAttribute('aria-current', 'location');
  currentRoom = nextRoom;
}

function requestWalkthroughUpdate() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(updateWalkthrough);
}

function initializeDetails() {
  const dialog = document.querySelector('.exhibit-dialog');
  if (typeof dialog?.showModal !== 'function') return;

  const title = dialog.querySelector('#detail-title');
  const kicker = dialog.querySelector('.detail-kicker');
  const intro = dialog.querySelector('.detail-intro');
  const description = dialog.querySelector('#detail-description');
  const poster = dialog.querySelector('.detail-poster');
  const mount = dialog.querySelector('.detail-model');
  const controls = dialog.querySelector('.model-controls');
  const status = dialog.querySelector('.model-status');
  const closeDetail = dialog.querySelector('.close-detail');
  const rotateLeft = controls.querySelector('.rotate-left');
  const rotateRight = controls.querySelector('.rotate-right');
  const resetView = controls.querySelector('.reset-view');

  const canvas = document.createElement('canvas');
  canvas.className = 'room-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  let trigger;
  let modelSession;
  let viewer;
  let viewerModule;
  let viewerPromise;
  let contextLost = false;
  let pointer;

  function resizeModel() {
    if (!modelSession || !dialog.open || dialog.dataset.modelState !== 'interactive') return;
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

  function closeModel(message = '') {
    const controlsHadFocus = controls.contains(document.activeElement);
    modelSession = undefined;
    stopDragging();
    resizeObserver?.disconnect();
    viewer?.setVisible(false);
    canvas.remove();

    dialog.dataset.modelState = 'still';
    status.textContent = message;
    if (dialog.open && controlsHadFocus) closeDetail.focus({ preventScroll: true });
  }

  function loadViewerModule() {
    viewerModule ??= import('./viewer.js?v=3e7f049ff599').catch((error) => {
      viewerModule = undefined;
      throw error;
    });
    return viewerModule;
  }

  function getViewer() {
    viewerPromise ??= loadViewerModule()
      .then(({ createViewer }) => {
        viewer = createViewer(canvas, {
          onContextLost(lost) {
            contextLost = lost;
            if (lost && modelSession) closeModel('The 3D view was interrupted.');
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

  async function openModel() {
    if (modelSession || !dialog.open) return;
    const session = { exhibit: dialog.dataset.exhibit };
    modelSession = session;
    dialog.dataset.modelState = 'loading';
    status.textContent = 'Loading 3D view…';

    try {
      // Give the still image a paint before initializing the WebGL renderer.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (modelSession !== session || !dialog.open) return;
      const ready = await getViewer();
      if (modelSession !== session || !dialog.open) return;
      if (!ready || contextLost) {
        closeModel('3D is unavailable in this browser.');
        return;
      }

      mount.append(canvas);
      ready.resize(mount.clientWidth, mount.clientHeight);
      ready.setVisible(true);
      ready.show(session.exhibit, { animate: false });
      ready.drawFrame();
      dialog.dataset.modelState = 'interactive';
      resizeObserver?.observe(mount);

      status.textContent = 'Drag to rotate or use the controls.';
    } catch {
      if (modelSession === session && dialog.open) {
        closeModel('The 3D view could not load.');
      }
    }
  }

  for (const { element } of rooms) {
    const openDetail = element.querySelector('.room-open');
    const { poster: posterSource, posterAlt } = openDetail.dataset;
    const exhibit = element.dataset.exhibit;
    const [summary, details] = element.querySelectorAll('#details-' + exhibit + ' p');
    openDetail.setAttribute('aria-haspopup', 'dialog');

    openDetail.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (dialog.open) return;

      closeModel();
      dialog.dataset.exhibit = exhibit;
      title.textContent = element.querySelector('.room-heading h2').textContent.trim();
      kicker.textContent = element.querySelector('.room-heading .eyebrow').textContent.trim();
      intro.textContent = summary.textContent.trim();
      description.textContent = details.textContent.trim();
      poster.src = posterSource;
      poster.alt = posterAlt;

      try {
        dialog.showModal();
      } catch {
        return;
      }
      event.preventDefault();
      trigger = openDetail;
      closeDetail.focus({ preventScroll: true });
      openModel();
    });
  }

  closeDetail.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const { top, right, bottom, left } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    closeModel();
    trigger?.focus({ preventScroll: true });
    trigger = undefined;
  });

  rotateLeft.addEventListener('click', () => viewer?.rotate(-Math.PI / 6));
  rotateRight.addEventListener('click', () => viewer?.rotate(Math.PI / 6));
  resetView.addEventListener('click', () => viewer?.reset());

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

  const guide = document.querySelector('.gallery-guide');
  if (guide && 'IntersectionObserver' in window && !navigator.connection?.saveData) {
    const prefetch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      prefetch.disconnect();
      loadViewerModule().catch(() => {});
    }, { rootMargin: '180px' });
    prefetch.observe(guide);
  }

  document.documentElement.classList.add('has-exhibit-dialog');
}

document.documentElement.classList.add('gallery-enhanced');
window.addEventListener('scroll', requestWalkthroughUpdate, { passive: true });
window.addEventListener('resize', requestWalkthroughUpdate);
window.addEventListener('hashchange', requestWalkthroughUpdate);
window.addEventListener('pageshow', requestWalkthroughUpdate);
reducedMotion.addEventListener?.('change', requestWalkthroughUpdate);
requestWalkthroughUpdate();
initializeDetails();
