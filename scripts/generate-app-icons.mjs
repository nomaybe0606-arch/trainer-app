import { readFile, mkdir, writeFile, access } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';

// Rasterize the established vector; no new branding or remote assets.
const svg = await readFile(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const directory = new URL('../public/icons/', import.meta.url);
await mkdir(directory, { recursive: true });
for (const size of [180, 192, 512]) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size }, background: '#002099' }).render().asPng();
  await writeFile(new URL(`icon-${size}.png`, directory), png);
}
const iosIcon = new URL('../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', import.meta.url);
await writeFile(iosIcon, new Resvg(svg, { fitTo: { mode: 'width', value: 1024 }, background: '#002099' }).render().asPng());
console.log('CoachMode PWA and iOS icons generated from public/favicon.svg.');
const android = new URL('../android/app/src/main/res/', import.meta.url);
try { await access(android); } catch { process.exit(0); }
const foreground = svg.replace('viewBox="0 0 64 64"', 'viewBox="0 0 108 108"')
  .replace(/(<svg[^>]+>)/, '$1<g transform="translate(22 22)">').replace('</svg>', '</g></svg>');
for (const [density, size] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
  const folder = new URL(`mipmap-${density}/`, android);
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size }, background: '#002099' }).render().asPng();
  await writeFile(new URL('ic_launcher.png', folder), png);
  await writeFile(new URL('ic_launcher_round.png', folder), png);
  const adaptive = new Resvg(foreground, { fitTo: { mode: 'width', value: size * 108 / 48 } }).render().asPng();
  await writeFile(new URL('ic_launcher_foreground.png', folder), adaptive);
}
console.log('Android launcher icons generated from the same vector.');
