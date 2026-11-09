// Zkopíruje potřebné řezy písem (latin + latin-ext) do public/fonts a vytvoří fonts.css.
const fs = require('node:fs');
const path = require('node:path');

const out = path.join(__dirname, '..', 'public', 'fonts');
fs.mkdirSync(out, { recursive: true });
const fonts = [
  ['cormorant-garamond', ['400', '500', '600', '400-italic', '500-italic']],
  ['jost', ['300', '400', '500']],
];
let css = '/* Generováno skriptem scripts/build-fonts.js */\n';
for (const [pkg, variants] of fonts) {
  const dir = path.dirname(require.resolve(`@fontsource/${pkg}/package.json`));
  for (const v of variants) {
    for (const subset of ['latin-ext', 'latin']) {
      let block = fs.readFileSync(path.join(dir, `${subset}-${v}.css`), 'utf8');
      block = block.replace(/url\(\.\/files\/([^)]+)\)/g, (m, file) => {
        if (file.endsWith('.woff2')) fs.copyFileSync(path.join(dir, 'files', file), path.join(out, file));
        return `url(/fonts/${file})`;
      }).replace(/,\s*url\(\/fonts\/[^)]+\.woff\) format\('woff'\)/g, '');
      css += block + '\n';
    }
  }
}
fs.writeFileSync(path.join(out, 'fonts.css'), css);
console.log('Hotovo:', fs.readdirSync(out).length, 'souborů');
