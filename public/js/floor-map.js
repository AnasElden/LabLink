// Schematic lab floor map with the route from the entrance to the item's lab.
// Not to scale.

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
  const ty = target.y > 150 ? target.y : target.y + target.h; // the side facing the corridor
  const corridorY = 150;
  const route = `M${ENTRANCE.x} ${ENTRANCE.y} L${ENTRANCE.x + 40} ${ENTRANCE.y} Q${ENTRANCE.x + 60} ${ENTRANCE.y} ${ENTRANCE.x + 60} ${ENTRANCE.y - 20} L${ENTRANCE.x + 60} ${corridorY + 10} Q${ENTRANCE.x + 60} ${corridorY} ${ENTRANCE.x + 70} ${corridorY} L${tx - 10} ${corridorY} Q${tx} ${corridorY} ${tx} ${corridorY + (ty > corridorY ? 10 : -10)} L${tx} ${ty}`;

  const rooms = Object.entries(ROOMS).map(([name, r]) => {
    const on = name === location;
    return `<g>
      <rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="3" fill="${on ? '#0d5a45' : '#ffffff'}" stroke="${on ? '#0d5a45' : '#aab5ae'}"/>
      <text x="${r.x + 12}" y="${r.y + 24}" font-size="13" font-weight="700" fill="${on ? '#ffffff' : '#3d4a43'}">${name}</text>
      <text x="${r.x + 12}" y="${r.y + 42}" font-size="11" fill="${on ? '#dcebe4' : '#5b6861'}">${r.floor}</text>
    </g>`;
  }).join('');

  const tpl = document.createElement('template');
  tpl.innerHTML = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 260" role="img" aria-label="Map: route from the main entrance to ${location}">
    <rect width="520" height="260" fill="#f3f5f3"/>
    <rect x="20" y="140" width="480" height="20" rx="10" fill="#dfe5e0"/>
    <rect x="90" y="140" width="20" height="100" rx="10" fill="#dfe5e0"/>
    ${rooms}
    <path class="route-line" d="${route}" fill="none" stroke="#16201b" stroke-width="2.5" stroke-dasharray="1 6" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="${ENTRANCE.x - 9}" y="${ENTRANCE.y - 9}" width="18" height="18" rx="2" fill="#16201b"/>
    <text x="${ENTRANCE.x - 14}" y="${ENTRANCE.y + 30}" font-size="11" font-weight="600" fill="#3d4a43">Entrance</text>
    <circle cx="${tx}" cy="${ty}" r="6" fill="#a85a12" stroke="#fff" stroke-width="2"/>
    <text x="20" y="28" font-size="10" fill="#5b6861">Schematic, not to scale</text>
  </svg>`;
  return { svg: tpl.content.firstElementChild, floor: target.floor, wing: target.wing };
}
