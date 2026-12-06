// Schematic lab floor map with an animated route from the entrance to the item's lab.
// Adapted from the delivery-tracking map in the design reference. Not to scale.

const ROOMS = {
  'Lab B101': { x: 70, y: 60, w: 120, h: 70, floor: 'Ground floor', wing: 'B' },
  'Lab B204': { x: 220, y: 60, w: 130, h: 70, floor: 'Floor 2', wing: 'B' },
  'Lab C010': { x: 380, y: 60, w: 110, h: 70, floor: 'Ground floor', wing: 'C' },
  'Media Lab': { x: 380, y: 170, w: 110, h: 70, floor: 'Ground floor', wing: 'C' }
};
const ENTRANCE = { x: 40, y: 205 };

export function floorMap(location) {
  const target = ROOMS[location];
  if (!target) return null;
  const tx = target.x + target.w / 2;
  const ty = target.y + target.h / 2;
  const corridorY = 150;
  const route = `M${ENTRANCE.x} ${ENTRANCE.y} L${ENTRANCE.x + 40} ${ENTRANCE.y} Q${ENTRANCE.x + 60} ${ENTRANCE.y} ${ENTRANCE.x + 60} ${ENTRANCE.y - 20} L${ENTRANCE.x + 60} ${corridorY + 10} Q${ENTRANCE.x + 60} ${corridorY} ${ENTRANCE.x + 70} ${corridorY} L${tx - 10} ${corridorY} Q${tx} ${corridorY} ${tx} ${corridorY - 10} L${tx} ${ty + 8}`;

  const rooms = Object.entries(ROOMS).map(([name, r]) => {
    const on = name === location;
    return `<g>
      <rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="10" fill="${on ? '#12161c' : '#ffffff'}" stroke="${on ? '#12161c' : '#cfd8e2'}"/>
      <text x="${r.x + 12}" y="${r.y + 24}" font-size="13" font-weight="700" fill="${on ? '#ffffff' : '#3c4654'}">${name}</text>
      <text x="${r.x + 12}" y="${r.y + 42}" font-size="11" fill="${on ? '#c9d3de' : '#5f6b78'}">${r.floor}</text>
    </g>`;
  }).join('');

  const tpl = document.createElement('template');
  tpl.innerHTML = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 260" role="img" aria-label="Map: route from the main entrance to ${location}">
    <defs>
      <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#e3e9ef" stroke-width="1"/></pattern>
    </defs>
    <rect width="520" height="260" fill="#f2f5f8"/><rect width="520" height="260" fill="url(#grid)"/>
    <rect x="20" y="140" width="480" height="20" rx="10" fill="#e3e9ef"/>
    <rect x="90" y="140" width="20" height="100" rx="10" fill="#e3e9ef"/>
    ${rooms}
    <path d="${route}" fill="none" stroke="#9fb0c2" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity=".45"/>
    <path class="route-line" d="${route}" fill="none" stroke="#12161c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="${ENTRANCE.x - 9}" y="${ENTRANCE.y - 9}" width="18" height="18" rx="4" fill="#12161c"/>
    <text x="${ENTRANCE.x - 14}" y="${ENTRANCE.y + 30}" font-size="11" font-weight="700" fill="#3c4654">ENTRANCE</text>
    <circle class="route-pin" cx="${tx}" cy="${ty + 8}" r="10" fill="#e9a83a" opacity=".5"/>
    <circle cx="${tx}" cy="${ty + 8}" r="9" fill="#e9a83a" stroke="#fff" stroke-width="3"/>
    <text x="508" y="250" font-size="10" text-anchor="end" fill="#5f6b78">Schematic, not to scale</text>
  </svg>`;
  return { svg: tpl.content.firstElementChild, floor: target.floor, wing: target.wing };
}
