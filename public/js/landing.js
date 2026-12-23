// Landing page: the real board from the API, and the 3D lab board next to the title.
import { getDemo, getEquipment, getSchedule } from './api.js';
import { getUser, renderUserBox } from './session.js';
import { dayHeads, itemRow } from './board.js';
import { categoryArt } from './art.js';
import { startOfDay } from './time.js';

const board = document.getElementById('board');
const from = startOfDay(new Date());

renderUserBox();

Promise.all([getEquipment(), getSchedule(from, 7)]).then(([items, bookings]) => {
  const user = getUser();
  // The busiest items first: they show best what a bar means.
  const count = (item) => bookings.filter((b) => b.equipment_id === item.id).length;
  const shown = items.filter((i) => i.status !== 'maintenance').sort((a, b) => count(b) - count(a)).slice(0, 5);
  document.getElementById('board-days').replaceChildren(...dayHeads(from));
  document.getElementById('equipment-list').replaceChildren(...shown.map((i) => itemRow(i, bookings, from, !user || user.role === 'student')));
  board.hidden = shown.length === 0;
}).catch(() => { board.hidden = true; }); // the rest of the page still makes sense without it

getDemo().then(({ enabled }) => { document.getElementById('demo-link').hidden = !enabled || Boolean(getUser()); }).catch(() => {});

// The 3D scene is large, so it loads after the first paint, and not at all on phones.
if (window.matchMedia('(min-width: 1000px)').matches) {
  const stage = document.getElementById('hero-stage');
  requestAnimationFrame(() => {
    import('./hero3d.js').then(({ mountHero3D }) => mountHero3D(stage)).catch(() => {
      stage.classList.add('fallback');
      stage.append(categoryArt('microcontrollers'));
    });
  });
}
