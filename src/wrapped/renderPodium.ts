import { createCanvas, loadImage, Image, SKRSContext2D } from '@napi-rs/canvas';
import { categories, WrappedCategory } from './categories';
import { LeaderboardEntry } from '../services/wrappedService';

// Podium image for /wrapped category: the top 3 on a podium, then places 4-10.

const WIDTH = 1000;
const HEIGHT = 1400;
const LIST_SIZE = 7;
const FONT = '"Noto Sans", "DejaVu Sans", "Liberation Sans", "Noto Color Emoji", sans-serif';

// One accent per category, cycling in list order
const ACCENTS = ['#1ed760', '#ff4632', '#f573a0', '#ffc864', '#4100f5', '#2d46b9', '#ff6437', '#509bf5', '#cdf564', '#b49bc8', '#f037a5'];
const PODIUM = [
  { place: 0, color: '#f5c518', avatar: 170, height: 230 }, // 1st, center
  { place: 1, color: '#c0c7d1', avatar: 140, height: 170 }, // 2nd, left
  { place: 2, color: '#cd7f32', avatar: 140, height: 125 }, // 3rd, right
];
const COLUMN_X = [WIDTH / 2, WIDTH / 2 - 300, WIDTH / 2 + 300];

const avatarCache = new Map<string, Promise<Image | null>>();

const loadAvatar = (url: string) => {
  let pending = avatarCache.get(url);
  if (!pending) {
    pending = fetch(url, { signal: AbortSignal.timeout(5000) })
      .then(async (res) => (res.ok ? loadImage(Buffer.from(await res.arrayBuffer())) : null))
      .catch(() => null);
    avatarCache.set(url, pending);
  }
  return pending;
};

const fitText = (ctx: SKRSContext2D, text: string, maxWidth: number) => {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
};

const drawAvatar = (ctx: SKRSContext2D, img: Image | null, entry: LeaderboardEntry, cx: number, cy: number, size: number, ring?: string) => {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size);
  } else {
    ctx.fillStyle = '#3a3a4a';
    ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(size * 0.45)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(entry.displayName.charAt(0).toUpperCase(), cx, cy);
  }
  ctx.restore();
  if (ring) {
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2 + 3, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = ring;
    ctx.stroke();
  }
};

const value = (entry: LeaderboardEntry, category: WrappedCategory) =>
  `${entry.value.toLocaleString('en-US')} ${category.unit}`;

export const renderPodium = async (category: WrappedCategory, entries: LeaderboardEntry[], year: number) => {
  const accent = ACCENTS[categories.indexOf(category) % ACCENTS.length];
  const shown = entries.slice(0, 3 + LIST_SIZE);
  const avatars = await Promise.all(shown.map((e) => (e.avatarUrl ? loadAvatar(e.avatarUrl) : null)));

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');

  // Background
  const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bg.addColorStop(0, '#191428');
  bg.addColorStop(1, '#09090f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, WIDTH, 12);

  // Header
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = accent;
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillText(`SERVER WRAPPED ${year}`, WIDTH / 2, 70);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 68px ${FONT}`;
  ctx.fillText(fitText(ctx, category.name, WIDTH - 80), WIDTH / 2, 150);
  ctx.fillStyle = '#a7a7b8';
  ctx.font = `italic 28px ${FONT}`;
  ctx.fillText(fitText(ctx, category.blurb, WIDTH - 80), WIDTH / 2, 195);

  // Podium
  const floor = 760;
  for (const step of PODIUM) {
    const entry = shown[step.place];
    const cx = COLUMN_X[step.place];
    const top = floor - step.height;

    ctx.fillStyle = step.color;
    ctx.beginPath();
    ctx.roundRect(cx - 130, top, 260, step.height, [14, 14, 0, 0]);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.font = `bold ${step.place === 0 ? 110 : 90}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(entry?.rank ?? step.place + 1), cx, top + step.height / 2 + 38);

    if (!entry) continue;
    const avatarY = top - 120 - step.avatar / 2;
    drawAvatar(ctx, avatars[step.place], entry, cx, avatarY, step.avatar, step.color);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${step.place === 0 ? 34 : 30}px ${FONT}`;
    ctx.fillText(fitText(ctx, entry.displayName, 280), cx, top - 62);
    ctx.fillStyle = accent;
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillText(value(entry, category), cx, top - 24);
  }
  ctx.fillStyle = '#2a2a3a';
  ctx.fillRect(40, floor, WIDTH - 80, 6);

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
    ctx.fillStyle = '#a7a7b8';
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText(`#${entry.rank}`, 70, mid);
    drawAvatar(ctx, avatars[i + 3], entry, 185, mid, 50);
    ctx.font = `bold 30px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    const valueText = value(entry, category);
    ctx.fillText(valueText, WIDTH - 70, mid);
    const valueWidth = ctx.measureText(valueText).width;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fitText(ctx, entry.displayName, WIDTH - 70 - valueWidth - 40 - 230), 230, mid);
    ctx.textBaseline = 'alphabetic';
  });

  return canvas.encode('png');
};
