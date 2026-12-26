// Maakt demo.html: de hele app in een bestand, met voorbeelddata.
const fs = require('fs'), r = f => fs.readFileSync(f, 'utf8');
let h = r('index.html').replace(/<link rel="(manifest|apple-touch-icon|icon)".*\n/g, '').replace(/<script src="config.js"><\/script>\n/, '').replace(/ ?,viewport-fit=cover/, '');
h = h.replace('<link rel="stylesheet" href="app.css">', () => `<style>\n${r('app.css')}</style>`).replace(/<script src="([\w-]+\.js)"><\/script>/g, (_, f) => `<script>\n${r(f)}</script>`);
fs.writeFileSync('demo.html', h);
