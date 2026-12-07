// Vercel build step (package.json "vercel-build").
// 1. Prepares the database: tables, seed equipment and sample accounts (does nothing if they exist).
// 2. Copies the Three.js files the landing page needs into public/vendor, because on Vercel the
//    static pages are served directly and do not pass through Express (server/app.js serves them locally).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');

execFileSync(process.execPath, [path.join(root, 'db', 'setup.js')], { stdio: 'inherit' });

const three = path.join(root, 'node_modules', 'three');
const copies = [
  [path.join(three, 'build'), path.join(root, 'public', 'vendor', 'three')],
  [path.join(three, 'examples', 'jsm', 'environments', 'RoomEnvironment.js'),
    path.join(root, 'public', 'vendor', 'three-addons', 'environments', 'RoomEnvironment.js')],
  [path.join(three, 'examples', 'jsm', 'geometries', 'RoundedBoxGeometry.js'),
    path.join(root, 'public', 'vendor', 'three-addons', 'geometries', 'RoundedBoxGeometry.js')]
];
for (const [from, to] of copies) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
}
console.log('Copied Three.js files to public/vendor.');
