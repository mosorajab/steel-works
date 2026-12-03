const stage = document.querySelector('.model-stage');
const canvas = stage.querySelector('.model-canvas');
const poster = stage.querySelector('.model-poster');
const controls = stage.querySelector('.view-controls');
const status = stage.querySelector('.view-status');
const switcher = document.querySelector('.object-switcher');
const tabs = [...switcher.querySelectorAll('.object-tab')];
const infos = new Map([...document.querySelectorAll('[data-object-panel]')].map((panel) => [panel.id, panel]));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const touchInput = window.matchMedia('(pointer: coarse)');

let selected;
let viewer;
let drag;

function viewerState(ready) {
  stage.dataset.state = ready ? 'interactive' : 'still';
  controls.hidden = !ready;
  status.textContent = ready ? (touchInput.matches ? 'Swipe to rotate' : 'Drag to rotate') : 'Concept render';
}

function select(tab, { updateAddress = true } = {}) {
  const next = tab.dataset.object;
  if (next === selected) return;
  selected = next;
  for (const item of tabs) {
    const isActive = item === tab;
    item.setAttribute('aria-selected', String(isActive));
    item.tabIndex = isActive ? 0 : -1;
    infos.get(item.dataset.object).hidden = !isActive;
  }

  stage.dataset.model = selected;
  poster.src = infos.get(selected).querySelector('img').src;
  stage.querySelector('.model-visual').classList.remove('change-view');
  requestAnimationFrame(() => stage.querySelector('.model-visual').classList.add('change-view'));
  viewer?.show(selected);
  if (updateAddress) history.replaceState(null, '', '#' + selected);
}

function syncSelection() {
  const tab = tabs.find((item) => item.hash === location.hash);
  if (tab) select(tab, { updateAddress: false });
}

switcher.setAttribute('role', 'tablist');
for (const [index, tab] of tabs.entries()) {
  const info = infos.get(tab.dataset.object);
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-controls', info.id);
  info.setAttribute('role', 'tabpanel');
  info.setAttribute('aria-labelledby', tab.id);
  info.tabIndex = 0;
  tab.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    select(tab);
  });
  tab.addEventListener('keydown', (event) => {
    const positions = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    if (event.key === ' ') {
      event.preventDefault();
      select(tab);
      return;
    }
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    const next = tabs[positions[event.key]];
    next.focus();
    select(next);
  });
}

stage.hidden = false;
document.documentElement.classList.add('has-collection');
syncSelection();
if (!selected) select(tabs[0], { updateAddress: false });
window.addEventListener('hashchange', syncSelection);

async function loadViewer() {
  try {
    const { createViewer } = await import('./viewer.js');
    viewer = createViewer(canvas, { onContextLost: (lost) => viewerState(!lost) });
    if (!viewer) return;

    const visual = canvas.parentElement;
    const sizeViewer = () => viewer.resize(visual.clientWidth, visual.clientHeight);
    sizeViewer();
    viewer.show(selected);
    viewer.drawFrame();
    viewerState(true);

    if ('ResizeObserver' in window) new ResizeObserver(sizeViewer).observe(visual);
    else window.addEventListener('resize', sizeViewer);

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        const inView = entry.intersectionRatio >= 0.12;
        viewer.setVisible(inView);
        if (inView) viewer.drawFrame();
        stage.toggleAttribute('data-canvas-in-view', inView);
      }, { threshold: 0.12 }).observe(visual);
    } else {
      stage.setAttribute('data-canvas-in-view', '');
    }
  } catch (error) {
    console.warn('The interactive model is unavailable.', error);
  }
}

if ('IntersectionObserver' in window) {
  const loader = new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    loadViewer();
  }, { rootMargin: '180px' });
  loader.observe(stage);
} else {
  loadViewer();
}

canvas.addEventListener('pointerdown', (event) => {
  if (!viewer || drag || event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add('is-dragging');
});
canvas.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.pointerType === 'touch' ? 0 : event.clientY - drag.y;
  drag.x = event.clientX;
  drag.y = event.clientY;
  viewer.rotate(dx * 0.011, dy * 0.008, true);
});
canvas.addEventListener('lostpointercapture', () => {
  drag = undefined;
  canvas.classList.remove('is-dragging');
});

controls.querySelector('.rotate-left').addEventListener('click', () => viewer?.rotate(-Math.PI / 6));
controls.querySelector('.rotate-right').addEventListener('click', () => viewer?.rotate(Math.PI / 6));
controls.querySelector('.reset-view').addEventListener('click', () => viewer?.reset());

const angle = document.querySelector('#fold-angle');
const foldValue = document.querySelector('#fold-value');
const foldStage = document.querySelector('.fold-stage');
let manualFold = false;

function setFold(degrees) {
  angle.value = degrees;
  foldStage.style.setProperty('--fold-angle', `${degrees}deg`);
  foldValue.value = `${degrees}°`;
  angle.setAttribute('aria-valuetext', `${degrees} degrees`);
}

angle.closest('.fold-control').hidden = false;
angle.addEventListener('input', () => {
  manualFold = true;
  setFold(angle.valueAsNumber);
});

const hero = document.querySelector('.hero');
const heading = document.querySelector('.section-heading');
const collection = document.querySelector('.objects');
const gallery = document.querySelector('.collection-body');
const bend = document.querySelector('.bend-frame');
const foldDemo = document.querySelector('.fold-demo');
let motionFrame = 0;

function clampProgress(value) {
  return Math.max(0, Math.min(1, value));
}

function enterProgress(top, start, end) {
  const progress = clampProgress((start - top) / (start - end));
  return progress * progress * (3 - 2 * progress);
}

function renderScroll() {
  motionFrame = 0;
  if (reducedMotion.matches) return;

  const viewport = window.innerHeight;
  const heroTop = hero.getBoundingClientRect().top;
  const headingTop = heading.getBoundingClientRect().top / viewport;
  const galleryTop = gallery.getBoundingClientRect().top / viewport;
  const bendTop = bend.getBoundingClientRect().top / viewport;
  const foldTop = foldDemo.getBoundingClientRect().top / viewport;

  const photoDrift = clampProgress(-heroTop / (viewport * .7)) * 1.4;
  hero.style.setProperty('--photo-drift', `${photoDrift.toFixed(3)}%`);
  collection.style.setProperty('--chapter-enter', enterProgress(headingTop, .97, .68).toFixed(3));
  collection.style.setProperty('--gallery-enter', enterProgress(galleryTop, .96, .47).toFixed(3));
  bend.style.setProperty('--bend-enter', enterProgress(bendTop, .95, .62).toFixed(3));

  if (!manualFold) {
    const angleAtScroll = Math.round(72 * enterProgress(foldTop, .95, .48));
    if (angle.valueAsNumber !== angleAtScroll) setFold(angleAtScroll);
  }
}

function queueScroll() {
  if (!motionFrame && !reducedMotion.matches) motionFrame = requestAnimationFrame(renderScroll);
}

window.addEventListener('scroll', queueScroll, { passive: true });
window.addEventListener('resize', queueScroll);
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches && !manualFold) setFold(Number(angle.defaultValue));
  else queueScroll();
});
queueScroll();
