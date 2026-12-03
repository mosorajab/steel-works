const productDialog = document.querySelector('.object-dialog');

if (typeof productDialog.showModal === 'function') {
  const photo = document.querySelector('#object-photo');
  const title = document.querySelector('#object-title');
  const description = document.querySelector('#object-description');

  document.querySelectorAll('.object-card').forEach((card) => {
    const button = card.querySelector('.object-button');
    const image = card.querySelector('.object-image');

    button.hidden = false;
    button.addEventListener('click', () => {
      photo.src = image.src;
      photo.alt = image.alt;
      title.textContent = card.querySelector('h3').textContent;
      description.textContent = card.querySelector('template').content.textContent.trim();
      productDialog.showModal();
    });
  });

  productDialog.addEventListener('click', (event) => {
    if (event.target === productDialog) productDialog.close();
  });
}

const angle = document.querySelector('#fold-angle');
const foldValue = document.querySelector('#fold-value');
const stage = document.querySelector('.fold-stage');

angle.closest('.fold-control').hidden = false;
angle.addEventListener('input', () => {
  stage.style.setProperty('--fold-angle', `${angle.value}deg`);
  foldValue.value = `${angle.value}°`;
  angle.setAttribute('aria-valuetext', `${angle.value} degrees`);
});
