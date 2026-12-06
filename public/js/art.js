// Isometric, shaded SVG drawings for each equipment category, plus the small corner-tab icons.
// Static, trusted markup (no user data), so building it from strings is safe.

const DEFS = `
<defs>
  <linearGradient id="g-pcb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a8a96"/><stop offset="1" stop-color="#14606b"/></linearGradient>
  <linearGradient id="g-dark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a414c"/><stop offset="1" stop-color="#191d23"/></linearGradient>
  <linearGradient id="g-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset=".5" stop-color="#b9c2cc"/><stop offset="1" stop-color="#e7ebef"/></linearGradient>
  <linearGradient id="g-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d5dde6"/></linearGradient>
  <linearGradient id="g-screen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f2a3a"/><stop offset="1" stop-color="#06141c"/></linearGradient>
  <linearGradient id="g-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#aab6c3"/><stop offset="1" stop-color="#8795a5"/></linearGradient>
  <radialGradient id="g-lens" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#6f8fb0"/><stop offset=".45" stop-color="#1b2735"/><stop offset="1" stop-color="#05080c"/></radialGradient>
</defs>`;

const SHADOW = '<ellipse cx="120" cy="158" rx="84" ry="10" fill="#1b2a3a" opacity=".14"/>';

const ART = {
  microcontrollers: `
    ${SHADOW}
    <path d="M30 104 L120 62 L210 104 L120 146 Z" fill="url(#g-pcb)"/>
    <path d="M30 104 L120 146 L120 154 L30 112 Z" fill="#0d4a53"/>
    <path d="M120 146 L210 104 L210 112 L120 154 Z" fill="#0a3a42"/>
    <path d="M58 98 L84 86 L102 94 L76 106 Z" fill="url(#g-metal)"/><path d="M76 106 L102 94 L102 102 L76 114 Z" fill="#8d98a4"/>
    <path d="M112 104 L150 86 L166 94 L128 112 Z" fill="url(#g-dark)"/>
    <g fill="#e3b04b">${Array.from({ length: 7 }, (_, i) => `<rect x="${116 + i * 5.2}" y="${110 - i * 2.5}" width="2" height="3"/>`).join('')}</g>
    <path d="M100 72 L160 100 L164 98 L104 70 Z" fill="#1b1f25"/>
    <path d="M70 116 L140 148 L144 146 L74 114 Z" fill="#1b1f25"/>
    <circle cx="176" cy="102" r="4" fill="#ffd25a"/><circle cx="176" cy="102" r="8" fill="#ffd25a" opacity=".25"/>
    <circle cx="186" cy="107" r="3" fill="#7cf0b0"/>`,
  electronics: `
    ${SHADOW}
    <path d="M44 60 L150 40 L198 62 L92 84 Z" fill="url(#g-light)"/>
    <path d="M44 60 L92 84 L92 146 L44 122 Z" fill="url(#g-side)"/>
    <path d="M92 84 L198 62 L198 124 L92 146 Z" fill="#eef2f6"/>
    <path d="M102 92 L164 79 L164 120 L102 133 Z" fill="url(#g-screen)"/>
    <path d="M106 112 l8 -10 l8 12 l8 -20 l8 16 l8 -8 l8 4" stroke="#5ff0c8" stroke-width="2" fill="none" stroke-linejoin="round"/>
    <circle cx="178" cy="86" r="6" fill="url(#g-dark)"/><circle cx="178" cy="104" r="6" fill="url(#g-dark)"/>
    <circle cx="186" cy="118" r="3" fill="#e9a83a"/>`,
  sensors: `
    ${SHADOW}
    <path d="M40 104 L120 70 L200 104 L120 138 Z" fill="url(#g-pcb)"/>
    <path d="M40 104 L120 138 L120 145 L40 111 Z" fill="#0d4a53"/><path d="M120 138 L200 104 L200 111 L120 145 Z" fill="#0a3a42"/>
    <g><ellipse cx="92" cy="96" rx="20" ry="11" fill="#c9d2dc"/><rect x="72" y="76" width="40" height="20" fill="url(#g-metal)"/><ellipse cx="92" cy="76" rx="20" ry="11" fill="#e8edf2"/><ellipse cx="92" cy="76" rx="13" ry="7" fill="#3a434e"/></g>
    <g><ellipse cx="148" cy="96" rx="20" ry="11" fill="#c9d2dc"/><rect x="128" y="76" width="40" height="20" fill="url(#g-metal)"/><ellipse cx="148" cy="76" rx="20" ry="11" fill="#e8edf2"/><ellipse cx="148" cy="76" rx="13" ry="7" fill="#3a434e"/></g>
    <path d="M178 66 q14 -10 28 0 M182 56 q10 -8 20 0" stroke="#4fa58a" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
  cameras: `
    ${SHADOW}
    <path d="M54 80 L150 56 L194 78 L98 102 Z" fill="#2c333d"/>
    <path d="M54 80 L98 102 L98 150 L54 128 Z" fill="#14181d"/>
    <path d="M98 102 L194 78 L194 126 L98 150 Z" fill="url(#g-dark)"/>
    <path d="M104 72 L132 65 L146 72 L118 79 Z" fill="#3a424d"/>
    <ellipse cx="146" cy="114" rx="30" ry="30" fill="#0b0e12"/>
    <ellipse cx="146" cy="114" rx="23" ry="23" fill="url(#g-lens)"/>
    <ellipse cx="139" cy="106" rx="6" ry="4" fill="#fff" opacity=".55"/>
    <circle cx="180" cy="90" r="3" fill="#e05a5a"/>`,
  laptops: `
    ${SHADOW}
    <path d="M36 118 L124 88 L206 120 L118 150 Z" fill="url(#g-light)"/>
    <path d="M36 118 L118 150 L118 156 L36 124 Z" fill="#a9b4c0"/><path d="M118 150 L206 120 L206 126 L118 156 Z" fill="#8f9cab"/>
    <path d="M124 88 L206 120 L206 44 L124 14 Z" fill="#dfe5ec"/>
    <path d="M130 92 L200 118 L200 50 L130 24 Z" fill="url(#g-screen)"/>
    <path d="M140 44 l40 15 M140 54 l52 19 M140 64 l28 10" stroke="#7fb4e6" stroke-width="3" stroke-linecap="round"/>
    <path d="M70 120 L124 101 L170 119 L116 138 Z" fill="#c4ccd6"/>`
};

const ICONS = {
  microcontrollers: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  electronics: '<path d="M3 12h3l2-6 4 12 3-9 2 3h4"/>',
  sensors: '<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
  cameras: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  laptops: '<rect x="5" y="5" width="14" height="10" rx="1"/><path d="M2 19h20"/>'
};

function svg(markup, viewBox, extra = '') {
  const tpl = document.createElement('template');
  tpl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" aria-hidden="true" focusable="false" ${extra}>${markup}</svg>`;
  return tpl.content.firstChild;
}

export function categoryArt(category) {
  return svg(DEFS + (ART[category] || ART.electronics), '0 0 240 170');
}

export function categoryIcon(category) {
  return svg(ICONS[category] || ICONS.electronics, '0 0 24 24', 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"');
}
