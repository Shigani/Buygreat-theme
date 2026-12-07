

try {
((wrapper, mode) => {/* LayoutHub assets/script.js */
function initImageComparison() {
  const container = wrapper.querySelector('.lh-image-comparison');
  if (!container) return;

  const layout = container.getAttribute('data-layout');
  const button = container.querySelector('.lh-comparison-button');
  if (!button) return;

  let isDragging = false;

  // ----- Desktop -----
  button.addEventListener('mousedown', () => (isDragging = true));
  wrapper.addEventListener('mouseup', () => (isDragging = false));
  wrapper.addEventListener('mouseleave', () => (isDragging = false));
  wrapper.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    handleMove(e.clientX, e.clientY);
  });

  // ----- Mobile -----
  button.addEventListener('touchstart', () => (isDragging = true), { passive: true });
  wrapper.addEventListener('touchend', () => (isDragging = false));
  wrapper.addEventListener('touchcancel', () => (isDragging = false));
  wrapper.addEventListener('touchmove', (e) => {
    if (!isDragging) return;
    const touch = e.touches[0];
    if (touch) handleMove(touch.clientX, touch.clientY);
  });

  function handleMove(clientX, clientY) {
    const rect = container.getBoundingClientRect();
    let percent;

    if (layout === 'horizontal') {
      percent = ((clientX - rect.left) / rect.width) * 100;
    } else if (layout === 'vertical') {
      percent = ((clientY - rect.top) / rect.height) * 100;
    } else {
      return;
    }

    percent = Math.max(0, Math.min(100, percent));
    container.style.setProperty('--percent', `${percent.toFixed(10)}%`);
    container.dataset.percent = `${percent}%`;
  }
}

setTimeout(() => {
  initImageComparison();
}, 300);


})(document.querySelector('section.lh-oyebgw'), 'live');
}catch(ex){console.error(ex)}
