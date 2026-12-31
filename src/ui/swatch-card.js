// The swatch card to share or print.
import { INK } from '../ink.js';

// Draws a 1080 x 1350 card: the crop, the color, the hex, the name and the recipe lines.
export async function drawSwatchCard({ hex, name, lines, settingsLine, thumbBlob, brand }) {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext('2d');
  await document.fonts.ready.catch(() => {});
  g.fillStyle = '#fbf7f0';
  g.fillRect(0, 0, 1080, 1350);
  const box = (x, y, w, h, r) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
  };
  g.lineWidth = 6;
  g.strokeStyle = INK;
  // Color block
  box(80, 80, 920, 520, 48);
  g.fillStyle = hex;
  g.fill();
  g.stroke();
  // Crop in the corner
  if (thumbBlob) {
    const bmp = await createImageBitmap(thumbBlob).catch(() => null);
    if (bmp) {
      g.save();
      box(660, 300, 280, 280, 36);
      g.clip();
      g.drawImage(bmp, 660, 300, 280, 280);
      g.restore();
      box(660, 300, 280, 280, 36);
      g.stroke();
    }
  }
  g.fillStyle = INK;
  g.font = '700 96px Caveat, cursive';
  g.fillText(name, 80, 720, 920);
  g.font = '800 56px Nunito, sans-serif';
  g.fillText(hex, 80, 800);
  g.font = '700 40px Nunito, sans-serif';
  let y = 900;
  for (const l of lines.slice(0, 5)) {
    g.fillText(l, 80, y, 920);
    y += 64;
  }
  g.fillStyle = '#5d5866';
  g.font = '600 32px Nunito, sans-serif';
  g.fillText(settingsLine, 80, Math.max(y + 20, 1230), 920);
  g.font = '700 44px Caveat, cursive';
  g.fillText(brand, 80, 1290);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
