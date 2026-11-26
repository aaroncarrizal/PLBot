import { createCanvas } from '@napi-rs/canvas';
import { categories, WrappedCategory } from './categories';
import { LeaderboardEntry } from '../services/wrappedService';
import { drawAvatar, drawBackground, drawHeader, drawPodium, fitText, FONT, loadRemoteImage, MUTED } from '../utils/images/canvasKit';

// Podium image for /wrapped category: the top 3 on a podium, then places 4-10.

const WIDTH = 1000;
const HEIGHT = 1400;
const LIST_SIZE = 7;

// One accent per category, cycling in list order
const ACCENTS = ['#1ed760', '#ff4632', '#f573a0', '#ffc864', '#4100f5', '#2d46b9', '#ff6437', '#509bf5', '#cdf564', '#b49bc8', '#f037a5'];

const value = (entry: LeaderboardEntry, category: WrappedCategory) =>
  `${entry.value.toLocaleString('en-US')} ${category.unit}`;

export const renderPodium = async (category: WrappedCategory, entries: LeaderboardEntry[], year: number) => {
  const accent = ACCENTS[categories.indexOf(category) % ACCENTS.length];
  const shown = entries.slice(0, 3 + LIST_SIZE);
  const avatars = await Promise.all(shown.map((e) => loadRemoteImage(e.avatarUrl)));

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  drawBackground(ctx, WIDTH, HEIGHT, accent);
  drawHeader(ctx, WIDTH, accent, `SERVER WRAPPED ${year}`, category.name, category.blurb);

  const floor = 760;
  drawPodium(
    ctx,
    WIDTH,
    floor,
    accent,
    shown.slice(0, 3).map((e, i) => ({ name: e.displayName, value: value(e, category), rank: e.rank, image: avatars[i] })),
  );

  // Places 4-10
  const rowHeight = 76;
  const listTop = floor + 50;
  shown.slice(3).forEach((entry, i) => {
    const y = listTop + i * rowHeight;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.beginPath();
      ctx.roundRect(40, y, WIDTH - 80, rowHeight - 8, 12);
      ctx.fill();
    }
    const mid = y + (rowHeight - 8) / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText(`#${entry.rank}`, 70, mid);
    drawAvatar(ctx, avatars[i + 3], 185, mid, 50, { fallbackText: entry.displayName.charAt(0).toUpperCase() });
    ctx.font = `bold 30px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    const valueText = value(entry, category);
    ctx.fillText(valueText, WIDTH - 70, mid);
    const valueWidth = ctx.measureText(valueText).width;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fitText(ctx, entry.displayName, WIDTH - 70 - valueWidth - 40 - 230), 230, mid);
  });

  return canvas.encode('png');
};
