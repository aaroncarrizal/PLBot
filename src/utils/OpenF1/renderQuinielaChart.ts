import { createCanvas } from '@napi-rs/canvas';
import { GpWeekend } from '../../api/OpenF1/getSeasonProgress';
import { drawAvatar, drawBackground, drawHeader, fitText, FONT, loadRemoteImage, MUTED } from '../images/canvasKit';

// /quiniela-season: cumulative points of each player's drivers, one point per GP weekend.

export interface ChartPlayer {
  name: string;
  avatarUrl?: string;
  /** Cumulative points after each weekend; null for weekends still to come */
  points: (number | null)[];
}

const WIDTH = 1200;
const ACCENT = '#e10600';
const LINE_COLORS = ['#1ed760', '#509bf5', '#f5c518', '#f573a0', '#ff6437', '#b49bc8', '#cdf564', '#2dd4bf', '#ffffff', '#ff9f43'];
const LEGEND_COLUMNS = 2;
const LEGEND_ROW = 60;

/** A round step so the y axis has about `target` gridlines: 1, 2, 2.5 or 5 times a power of ten. */
const niceStep = (max: number, target = 6) => {
  const raw = Math.max(max, 1) / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * magnitude).find(s => s >= raw)!;
  return step;
};

export const renderQuinielaChart = async (weekends: GpWeekend[], players: ChartPlayer[], season: number) => {
  const legendRows = Math.max(1, Math.ceil(players.length / LEGEND_COLUMNS));
  const legendTop = 240;
  const plotTop = legendTop + legendRows * LEGEND_ROW + 50;
  const plotHeight = 560;
  const plotBottom = plotTop + plotHeight;
  const plotLeft = 110;
  const plotRight = WIDTH - 50;
  const height = plotBottom + 170;

  const avatars = await Promise.all(players.map(p => loadRemoteImage(p.avatarUrl)));
  const done = weekends.filter(w => w.standings).length;

  const canvas = createCanvas(WIDTH, height);
  const ctx = canvas.getContext('2d');
  drawBackground(ctx, WIDTH, height, ACCENT);
  drawHeader(
    ctx,
    WIDTH,
    ACCENT,
    `F1 QUINIELA ${season}`,
    'Season so far',
    `Cumulative points of each player's drivers · ${done} of ${weekends.length} weekends done`,
  );

  // Legend: color, avatar, name, latest total
  const columnWidth = (WIDTH - 80) / LEGEND_COLUMNS;
  players.forEach((player, i) => {
    const color = LINE_COLORS[i % LINE_COLORS.length];
    const x = 40 + (i % LEGEND_COLUMNS) * columnWidth;
    const mid = legendTop + Math.floor(i / LEGEND_COLUMNS) * LEGEND_ROW + LEGEND_ROW / 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, mid - 4, 36, 8, 4);
    ctx.fill();
    drawAvatar(ctx, avatars[i], x + 76, mid, 44, { fallbackText: player.name.charAt(0).toUpperCase(), ring: color });
    const latest = [...player.points].reverse().find((p): p is number => p !== null) ?? 0;
    const total = `${latest.toLocaleString('en-US')} pts`;
    ctx.textBaseline = 'middle';
    ctx.font = `bold 28px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = color;
    ctx.fillText(total, x + columnWidth - 30, mid);
    const totalWidth = ctx.measureText(total).width;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fitText(ctx, player.name, columnWidth - 30 - totalWidth - 20 - 112), x + 112, mid);
  });

  // Axes
  const maxPoints = Math.max(0, ...players.flatMap(p => p.points.filter((v): v is number => v !== null)));
  const step = niceStep(maxPoints);
  const yMax = Math.max(step, Math.ceil(maxPoints / step) * step);
  const y = (v: number) => plotBottom - (v / yMax) * plotHeight;
  const xStep = weekends.length > 1 ? (plotRight - plotLeft) / (weekends.length - 1) : 0;
  const x = (i: number) => (weekends.length > 1 ? plotLeft + i * xStep : (plotLeft + plotRight) / 2);

  // Weekends still to come get a shaded band
  if (done < weekends.length) {
    const from = done > 0 ? x(done - 1) + xStep / 2 : plotLeft;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(from, plotTop, plotRight + 20 - from, plotHeight);
    ctx.fillStyle = MUTED;
    ctx.font = `italic 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('to go', (from + plotRight + 20) / 2, plotTop + 10);
  }

  ctx.font = `20px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let v = 0; v <= yMax; v += step) {
    ctx.fillStyle = v === 0 ? '#3a3a4a' : '#24243a';
    ctx.fillRect(plotLeft - 10, Math.round(y(v)), plotRight - plotLeft + 30, 2);
    ctx.fillStyle = MUTED;
    ctx.fillText(v.toLocaleString('en-US'), plotLeft - 20, y(v));
  }
  ctx.save();
  ctx.translate(30, (plotTop + plotBottom) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText('Points', 0, 0);
  ctx.restore();

  // GP labels, slanted so they fit
  ctx.font = `18px ${FONT}`;
  weekends.forEach((w, i) => {
    ctx.save();
    ctx.translate(x(i), plotBottom + 18);
    ctx.rotate(-Math.PI / 4);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = w.standings ? '#d0d0dc' : '#7a7a90';
    ctx.fillText(fitText(ctx, w.location, 190), 0, 0);
    ctx.restore();
  });

  // Lines, last player first so the leader is drawn on top
  [...players.keys()].reverse().forEach(i => {
    const color = LINE_COLORS[i % LINE_COLORS.length];
    const points = players[i].points
      .map((v, w) => (v === null ? null : { px: x(w), py: y(v) }))
      .filter((p): p is { px: number; py: number } => p !== null);
    if (!points.length) return;

    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    points.forEach((p, n) => (n === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py)));
    ctx.stroke();

    ctx.fillStyle = color;
    points.forEach((p, n) => {
      ctx.beginPath();
      ctx.arc(p.px, p.py, n === points.length - 1 ? 9 : 5, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  return canvas.encode('png');
};
