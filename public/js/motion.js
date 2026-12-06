// Motion helpers: scroll reveal and pointer tilt. Both switch off with prefers-reduced-motion.

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let observer = null;

// Fade + rise elements with class .reveal as they enter the viewport (staggered by --i).
export function reveal(root = document) {
  const items = root.querySelectorAll('.reveal:not(.in)');
  if (reducedMotion() || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('in'));
    return;
  }
  observer = observer || new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.style.transitionDelay = `${Math.min(Number(e.target.style.getPropertyValue('--i') || 0), 8) * 60}ms`;
        e.target.classList.add('in');
        observer.unobserve(e.target);
      }
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  items.forEach((el) => observer.observe(el));
}

// 3D tilt toward the pointer for elements with class .tilt (mouse/pen only).
export function tilt(root = document, max = 7) {
  if (reducedMotion()) return;
  root.querySelectorAll('.tilt:not([data-tilt])').forEach((el) => {
    el.dataset.tilt = '1';
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg) translateY(-4px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });
}
