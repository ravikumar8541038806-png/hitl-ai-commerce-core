// Copies static files into dist/ before Tailwind builds dist/styles.css.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(appRoot, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

cpSync(join(appRoot, 'index.html'), join(dist, 'index.html'));

// Copies app.js, config.js, favicon.svg, and _headers to the site root.
cpSync(join(appRoot, 'public'), dist, { recursive: true });

console.log('Copied static files to dist/.');
