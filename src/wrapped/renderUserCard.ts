import { createCanvas } from '@napi-rs/canvas';
import { categories } from './categories';
import { categoryAccent } from './style';
import { LeaderboardEntry, WrappedResults } from '../services/wrappedService';
import { drawAvatar, fitText, FONT, loadRemoteImage, MEDALS, MUTED, readableOnDark, setFittingFont } from '../utils/images/canvasKit';

// /wrapped user:@x: one person's rank and score in every category.

const WIDTH = 1080;
const ACCENT = '#1ed760';
const COLUMNS = 2;
const TILE_H = 150;
const GAP = 20;
const HEADER_H = 520;

/** Null if the user isn't a current, non-bot member. */
export const renderUserCard = async (results: WrappedResults, userId: string, year: number) => {
  const rows = categories.map((category) => {
    const entries = results.get(category.id)!;
    return { category, entry: entries.find((e) => e.userId === userId), members: entries.length };
  });
  const me = rows[0]?.entry;
  if (!me || rows.some((r) => !r.entry)) return null;

  const scored = rows.filter((r) => r.entry!.value > 0);
  const podiums = scored.filter((r) => r.entry!.rank <= 3).length;
  const wins = scored.filter((r) => r.entry!.rank === 1).length;

  const tileRows = Math.ceil(rows.length / COLUMNS);
  const height = HEADER_H + tileRows * (TILE_H + GAP) + 40;
  const avatar = await loadRemoteImage(me.avatarUrl);

  const canvas = createCanvas(WIDTH, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b0b12';
  ctx.fillRect(0, 0, WIDTH, height);
  const wash = ctx.createLinearGradient(0, 0, 0, HEADER_H + 200);
  wash.addColorStop(0, 'rgba(30, 215, 96, 0.5)');
  wash.addColorStop(1, 'rgba(30, 215, 96, 0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, WIDTH, HEADER_H + 200);

  // Header
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillText(`SERVER WRAPPED ${year}`, 60, 90);
  drawAvatar(ctx, avatar, WIDTH / 2, 250, 220, { fallbackText: me.displayName.charAt(0).toUpperCase(), ring: '#ffffff' });
  ctx.textAlign = 'center';
  setFittingFont(ctx, me.displayName, WIDTH - 120, 72, 44);
  ctx.fillText(fitText(ctx, me.displayName, WIDTH - 120), WIDTH / 2, 440);
  ctx.fillStyle = ACCENT;
  ctx.font = `bold 32px ${FONT}`;
  const summary = wins
    ? `Won ${wins} · top 3 in ${podiums} of ${rows.length} categories`
    : podiums
      ? `Top 3 in ${podiums} of ${rows.length} categories`
      : `Scored in ${scored.length} of ${rows.length} categories`;
  ctx.fillText(summary, WIDTH / 2, 490);

  // One tile per category
  const tileW = (WIDTH - 120 - GAP * (COLUMNS - 1)) / COLUMNS;
  rows.forEach(({ category, entry, members }, i) => {
    const e = entry as LeaderboardEntry;
    const x = 60 + (i % COLUMNS) * (tileW + GAP);
    const y = HEADER_H + 20 + Math.floor(i / COLUMNS) * (TILE_H + GAP);
    const accent = readableOnDark(categoryAccent(category));
    const active = e.value > 0;
    const medal = active && e.rank <= 3 ? MEDALS[e.rank - 1] : null;

    ctx.globalAlpha = active ? 1 : 0.45;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.beginPath();
    ctx.roundRect(x, y, tileW, TILE_H, 20);
    ctx.fill();
    ctx.fillStyle = categoryAccent(category);
    ctx.beginPath();
    ctx.roundRect(x, y, 10, TILE_H, [20, 0, 0, 20]);
    ctx.fill();
    if (medal) {
      ctx.strokeStyle = medal;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, tileW - 4, TILE_H - 4, 18);
      ctx.stroke();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = accent;
    ctx.font = `bold 28px ${FONT}`;
    ctx.fillText(fitText(ctx, category.name, tileW - 60), x + 34, y + 46);

    // Rank big on the left, score under it
    // A rank among people who all scored 0 means nothing, so show a dash instead
    const rankText = active ? `#${e.rank}` : '–';
    ctx.fillStyle = medal ?? '#ffffff';
    ctx.font = `bold 56px ${FONT}`;
    ctx.fillText(rankText, x + 34, y + 110);
    if (active) {
      const rankWidth = ctx.measureText(rankText).width;
      ctx.fillStyle = MUTED;
      ctx.font = `24px ${FONT}`;
      ctx.fillText(`of ${members}`, x + 44 + rankWidth, y + 108);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText(e.value.toLocaleString('en-US'), x + tileW - 30, y + 98);
    ctx.fillStyle = MUTED;
    ctx.font = `20px ${FONT}`;
    ctx.fillText(fitText(ctx, category.unit, tileW / 2 - 40), x + tileW - 30, y + 126);
    ctx.globalAlpha = 1;
  });

  return canvas.encode('png');
};
