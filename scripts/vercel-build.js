// Vercel build step (package.json "vercel-build").
// Prepares the database: tables, seed equipment and sample accounts (does nothing if they exist).
// The Three.js files for the landing page are not copied here: vercel.json sends /vendor/* to the
// Express function, which serves them from node_modules exactly as it does locally (server/app.js).
const path = require('path');
const { execFileSync } = require('child_process');

execFileSync(process.execPath, [path.join(__dirname, '..', 'db', 'setup.js')], { stdio: 'inherit' });
