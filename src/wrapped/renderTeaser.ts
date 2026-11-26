import { createCanvas } from '@napi-rs/canvas';
import { categories } from './categories';
import { categoryAccent } from './style';
import { fitText, FONT, MUTED, readableOnDark } from '../utils/images/canvasKit';

// Shown by /wrapped before it opens: a countdown and the categories with their winners hidden.

const WIDTH = 1080;
const ACCENT = '#1ed760';
const COLUMNS = 2;
const CHIP_H = 84;
const GAP = 16;
const GRID_TOP = 640;

export const renderTeaser = async (year: number, daysLeft: number, opensOn: string) => {
  const rows = Math.ceil(categories.length / COLUMNS);
  const height = GRID_TOP + rows * (CHIP_H + GAP) + 140;

  const canvas = createCanvas(WIDTH, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b0b12';
  ctx.fillRect(0, 0, WIDTH, height);
  const wash = ctx.createLinearGradient(0, 0, 0, height);
  wash.addColorStop(0, 'rgba(30, 215, 96, 0.55)');
  wash.addColorStop(0.5, 'rgba(30, 215, 96, 0.1)');
  wash.addColorStop(1, 'rgba(30, 215, 96, 0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, WIDTH, height);
  for (const [x, y, r, a] of [[WIDTH - 40, 140, 280, 0.16], [30, 520, 190, 0.1], [WIDTH - 140, height - 60, 160, 0.08]]) {
    ctx.fillStyle = `rgba(30, 215, 96, ${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillText('SERVER WRAPPED', 60, 90);

  ctx.textAlign = 'center';
  ctx.font = `bold 170px ${FONT}`;
  ctx.fillText(String(year), WIDTH / 2, 300);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(daysLeft > 1 ? 'DROPS IN' : 'DROPS', WIDTH / 2, 380);
  ctx.fillStyle = ACCENT;
  ctx.font = `bold 150px ${FONT}`;
  ctx.fillText(daysLeft > 1 ? `${daysLeft} days` : 'tomorrow', WIDTH / 2, 520);
  ctx.fillStyle = '#ffffff';
  ctx.font = `italic 34px ${FONT}`;
  ctx.fillText(opensOn, WIDTH / 2, 580);

  // Categories with the winners hidden
  const chipW = (WIDTH - 120 - GAP * (COLUMNS - 1)) / COLUMNS;
  categories.forEach((category, i) => {
    const x = 60 + (i % COLUMNS) * (chipW + GAP);
    const y = GRID_TOP + Math.floor(i / COLUMNS) * (CHIP_H + GAP);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.beginPath();
    ctx.roundRect(x, y, chipW, CHIP_H, 18);
    ctx.fill();
    ctx.fillStyle = categoryAccent(category);
    ctx.beginPath();
    ctx.roundRect(x, y, 10, CHIP_H, [18, 0, 0, 18]);
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillStyle = MUTED;
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText('???', x + chipW - 26, y + CHIP_H / 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = readableOnDark(categoryAccent(category));
    ctx.font = `bold 28px ${FONT}`;
    ctx.fillText(fitText(ctx, category.name, chipW - 130), x + 34, y + CHIP_H / 2);
  });

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.font = `italic 30px ${FONT}`;
  ctx.fillText('Keep yapping. Everything until then counts.', WIDTH / 2, height - 60);
  return canvas.encode('png');
};
