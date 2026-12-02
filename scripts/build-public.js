/* Copies the files visitors may download into dist-site/, which is all that Vercel
   serves as static files. A list of what IS public is safer than a list of what
   is not: server code, templates and notes stay private by default. */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'dist-site');

const PUBLIC = [
  'about.html', 'bylaws.html', 'carifest.html', 'culture.html', 'policy.html', '404.html',
  'favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'GCCA-logo-nobg.png',
  'robots.txt', 'site.webmanifest', 'assets', 'css', 'js',
];
const OPTIONAL = ['docs/gcca-bylaws.pdf'];

fs.rmSync(out, { recursive: true, force: true });
for (const item of [...PUBLIC, ...OPTIONAL.filter((f) => fs.existsSync(path.join(root, f)))]) {
  fs.cpSync(path.join(root, item), path.join(out, item), {
    recursive: true, filter: (source) => !path.basename(source).startsWith('.'),
  });
}

/* The dashboard's editor, from the installed package. */
const quill = path.join(root, 'node_modules', 'quill', 'dist');
fs.mkdirSync(path.join(out, 'js', 'vendor', 'quill'), { recursive: true });
for (const file of ['quill.js', 'quill.snow.css']) {
  fs.copyFileSync(path.join(quill, file), path.join(out, 'js', 'vendor', 'quill', file));
}
console.log('Public files are in dist-site/');
