// Generates the iPad app icon (ipad/Resources/Icon-76*.png) from an inline SVG. Run once: node scripts/ipad-icon.mjs
import sharp from 'sharp';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 152 152">
  <rect width="152" height="152" fill="#3b2a1e"/>
  <rect x="14" y="14" width="124" height="124" fill="#c9a46a"/>
  <rect x="24" y="24" width="104" height="104" fill="#7fb6e0"/>
  <circle cx="98" cy="52" r="12" fill="#ffd86b"/>
  <path d="M24 128 L62 72 L88 106 L104 88 L128 120 L128 128 Z" fill="#3f7d4e"/>
</svg>`;
for (const [name, size] of [['Icon-76.png', 76], ['Icon-76@2x.png', 152]]) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(`ipad/Resources/${name}`);
}
console.log('icons written');
