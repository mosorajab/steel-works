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
      new IntersectionObserver(([entry]) => viewer.setVisible(entry.isIntersecting)).observe(visual);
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

angle.closest('.fold-control').hidden = false;
angle.addEventListener('input', () => {
  foldStage.style.setProperty('--fold-angle', `${angle.value}deg`);
  foldValue.value = `${angle.value}°`;
  angle.setAttribute('aria-valuetext', `${angle.value} degrees`);
});

if (!reducedMotion.matches && 'IntersectionObserver' in window) {
  const reveal = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.animate([
        { transform: 'translateY(14px)', opacity: 0.65 },
        { transform: 'translateY(0)', opacity: 1 },
      ], { duration: 550, easing: 'cubic-bezier(.22,.8,.24,1)' });
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.18 });
  document.querySelectorAll('.section-heading, .bend-copy').forEach((item) => reveal.observe(item));
}
