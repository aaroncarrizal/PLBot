import { createCanvas, SKRSContext2D } from '@napi-rs/canvas';
import { WrappedCategory } from './categories';
import { categoryAccent } from './style';
import { LeaderboardEntry, WrappedStats } from '../services/wrappedService';
import { drawAvatar, fitText, FONT, loadRemoteImage, MEDALS, MUTED, readableOnDark, setFittingFont } from '../utils/images/canvasKit';

// Story-style slides for the general /wrapped: a cover with server numbers, then one slide per category.

const WIDTH = 1080;
const HEIGHT = 1350;
const COVER_ACCENT = '#1ed760';

const withAlpha = (hex: string, alpha: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

/** Dark background washed with the accent color from the top, plus a few soft circles for texture. */
const drawSlideBackground = (ctx: SKRSContext2D, accent: string) => {
  ctx.fillStyle = '#0b0b12';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const wash = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  wash.addColorStop(0, withAlpha(accent, 0.55));
  wash.addColorStop(0.55, withAlpha(accent, 0.12));
  wash.addColorStop(1, withAlpha(accent, 0));
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const [x, y, r, a] of [[WIDTH - 60, 120, 260, 0.18], [40, HEIGHT - 260, 200, 0.1], [WIDTH - 200, HEIGHT - 80, 140, 0.08]]) {
    ctx.fillStyle = withAlpha(accent, a);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
};

const drawKicker = (ctx: SKRSContext2D, text: string, right?: string) => {
  ctx.textBaseline = 'alphabetic';
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(text, 60, 90);
  if (right) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fillText(right, WIDTH - 60, 90);
  }
};

const formatDay = (date: Date) =>
  date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });

export interface CoverInfo {
  guildName: string;
  guildIconUrl?: string | null;
  year: number;
  stats: WrappedStats;
  slideCount: number;
}

export const renderCover = async ({ guildName, guildIconUrl, year, stats, slideCount }: CoverInfo) => {
  const icon = await loadRemoteImage(guildIconUrl);
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  drawSlideBackground(ctx, COVER_ACCENT);
  drawKicker(ctx, 'SERVER WRAPPED', `1/${slideCount}`);

  drawAvatar(ctx, icon, WIDTH / 2, 290, 220, { fallbackText: guildName.charAt(0).toUpperCase(), ring: '#ffffff' });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 190px ${FONT}`;
  ctx.fillText(String(year), WIDTH / 2, 600);
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillText(fitText(ctx, guildName, WIDTH - 120), WIDTH / 2, 670);

  // 2x2 grid of stat tiles
  const tiles = [
    { label: 'messages sent', value: stats.totalMessages.toLocaleString('en-US') },
    { label: 'people posted', value: stats.posters.toLocaleString('en-US') },
    {
      label: stats.busiestDay ? `busiest day · ${stats.busiestDay.messages.toLocaleString('en-US')} msgs` : 'busiest day',
      value: stats.busiestDay ? formatDay(stats.busiestDay.date) : '-',
    },
    {
      label: stats.topChannel ? `top channel · ${stats.topChannel.messages.toLocaleString('en-US')} msgs` : 'top channel',
      value: stats.topChannel ? `#${stats.topChannel.name ?? 'deleted-channel'}` : '-',
    },
  ];
  const tileW = (WIDTH - 120 - 30) / 2;
  const tileH = 200;
  tiles.forEach((tile, i) => {
    const x = 60 + (i % 2) * (tileW + 30);
    const y = 740 + Math.floor(i / 2) * (tileH + 30);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.roundRect(x, y, tileW, tileH, 24);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = COVER_ACCENT;
    setFittingFont(ctx, tile.value, tileW - 60, 64, 34);
    ctx.fillText(fitText(ctx, tile.value, tileW - 60), x + 30, y + 105);
    ctx.fillStyle = MUTED;
    ctx.font = `26px ${FONT}`;
    ctx.fillText(fitText(ctx, tile.label, tileW - 60), x + 30, y + 155);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.font = `italic 30px ${FONT}`;
  ctx.fillText('Swipe for the winners →', WIDTH / 2, HEIGHT - 70);
  return canvas.encode('png');
};

export const renderCategorySlide = async (
  category: WrappedCategory,
  entries: LeaderboardEntry[],
  year: number,
  slide: number,
  slideCount: number,
) => {
  const accent = categoryAccent(category);
  const accentText = readableOnDark(accent);
  const winners = entries.filter((e) => e.rank === 1 && e.value > 0);
  const winner = winners[0];
  // Next two places after the winner(s)
  const runnersUp = entries.filter((e) => e.rank > 1 && e.value > 0).slice(0, 2);
  const [winnerAvatar, ...runnerAvatars] = await Promise.all(
    [winner, ...runnersUp].map((e) => loadRemoteImage(e?.avatarUrl)),
  );

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  drawSlideBackground(ctx, accent);
  drawKicker(ctx, `SERVER WRAPPED ${year}`, `${slide}/${slideCount}`);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  setFittingFont(ctx, category.name, WIDTH - 120, 92, 56);
  ctx.fillText(fitText(ctx, category.name, WIDTH - 120), 60, 220);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.font = `italic 36px ${FONT}`;
  ctx.fillText(fitText(ctx, category.blurb, WIDTH - 120), 60, 280);

  if (!winner) {
    ctx.textAlign = 'center';
    ctx.fillStyle = MUTED;
    ctx.font = `bold 60px ${FONT}`;
    ctx.fillText('Nobody yet', WIDTH / 2, HEIGHT / 2 + 20);
    return canvas.encode('png');
  }

  drawAvatar(ctx, winnerAvatar, WIDTH / 2, 560, 360, { fallbackText: winner.displayName.charAt(0).toUpperCase(), ring: accentText });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  setFittingFont(ctx, winner.displayName, WIDTH - 120, 64, 40);
  ctx.fillText(fitText(ctx, winner.displayName, WIDTH - 120), WIDTH / 2, 830);
  if (winners.length > 1) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.font = `30px ${FONT}`;
    const others = winners.slice(1).map((w) => w.displayName);
    const text = `tied with ${others.slice(0, 2).join(', ')}${others.length > 2 ? ` +${others.length - 2}` : ''}`;
    ctx.fillText(fitText(ctx, text, WIDTH - 120), WIDTH / 2, 875);
  }

  // Big number with the unit after it, centered as one line
  const number = winner.value.toLocaleString('en-US');
  ctx.font = `bold 44px ${FONT}`;
  const unitText = ` ${category.unit}`;
  const unitWidth = ctx.measureText(unitText).width;
  const numberSize = setFittingFont(ctx, number, WIDTH - 120 - unitWidth, 150, 80);
  const numberWidth = ctx.measureText(number).width;
  const start = (WIDTH - numberWidth - unitWidth) / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = accentText;
  ctx.font = `bold ${numberSize}px ${FONT}`;
  ctx.fillText(number, start, 1030);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillText(unitText, start + numberWidth, 1030);

  // Runners-up
  const cardW = (WIDTH - 120 - 30) / 2;
  runnersUp.forEach((entry, i) => {
    const x = 60 + i * (cardW + 30);
    const y = 1110;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, 150, 24);
    ctx.fill();
    const medal = MEDALS[Math.min(entry.rank, 3) - 1] ?? MUTED;
    drawAvatar(ctx, runnerAvatars[i], x + 80, y + 75, 90, { fallbackText: entry.displayName.charAt(0).toUpperCase(), ring: medal });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = medal;
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillText(`#${entry.rank}`, x + 150, y + 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 32px ${FONT}`;
    ctx.fillText(fitText(ctx, entry.displayName, cardW - 180), x + 150, y + 92);
    ctx.fillStyle = MUTED;
    ctx.font = `24px ${FONT}`;
    ctx.fillText(fitText(ctx, `${entry.value.toLocaleString('en-US')} ${category.unit}`, cardW - 180), x + 150, y + 126);
  });

  return canvas.encode('png');
};
