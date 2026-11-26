import { createCanvas, Image, SKRSContext2D } from '@napi-rs/canvas';
import { FormattedDriverStanding } from '../../api/OpenF1/interfaces/FormattedDriverStanding';
import {
  drawAvatar,
  drawBackground,
  drawHeader,
  drawPodium,
  fitText,
  FONT,
  loadRemoteImage,
  MUTED,
} from '../images/canvasKit';

// Images for /quiniela, in the same style as the /wrapped podiums.

export interface QuinielaPlayer {
  name: string;
  avatarUrl?: string;
  total: number;
  rank: number;
  drivers: FormattedDriverStanding[];
}

const WIDTH = 1000;
const ACCENT = '#e10600'; // F1 red
const CHIP_COLUMNS = 3;
const CHIP_HEIGHT = 64;
const CHIP_GAP = 12;

const teamColor = (driver: FormattedDriverStanding) => (driver.teamColor ? `#${driver.teamColor}` : '#555566');
const pts = (n: number) => `${n.toLocaleString('en-US')} pts`;
const initial = (name: string) => name.charAt(0).toUpperCase();

const loadHeadshots = (drivers: FormattedDriverStanding[]) =>
  Promise.all(drivers.map((d) => loadRemoteImage(d.headshot)));

/** One driver as a compact chip: headshot, name, position and points. */
const drawDriverChip = (ctx: SKRSContext2D, driver: FormattedDriverStanding, headshot: Image | null, x: number, y: number, w: number) => {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, CHIP_HEIGHT, 10);
  ctx.fill();
  ctx.fillStyle = teamColor(driver);
  ctx.beginPath();
  ctx.roundRect(x, y, 6, CHIP_HEIGHT, [10, 0, 0, 10]);
  ctx.fill();

  const mid = y + CHIP_HEIGHT / 2;
  drawAvatar(ctx, headshot, x + 40, mid, 46, { fallbackText: String(driver.driverNumber), background: teamColor(driver) });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 21px ${FONT}`;
  ctx.fillText(fitText(ctx, driver.name, w - 82), x + 72, mid - 4);
  ctx.fillStyle = MUTED;
  ctx.font = `18px ${FONT}`;
  ctx.fillText(`P${driver.position} · ${pts(driver.points)}`, x + 72, mid + 20);
};

const chipRows = (player: QuinielaPlayer) => Math.max(1, Math.ceil(player.drivers.length / CHIP_COLUMNS));
const blockHeight = (player: QuinielaPlayer) => 76 + chipRows(player) * (CHIP_HEIGHT + CHIP_GAP) + 28;

/** /quiniela: podium of the top 3 players, then every player's drivers. Players must be sorted best first. */
export const renderQuinielaLeaderboard = async (players: QuinielaPlayer[], season: number) => {
  const floor = 760;
  const breakdownTop = floor + 60;
  const height = breakdownTop + 50 + players.reduce((sum, p) => sum + blockHeight(p), 0) + 20;

  const [avatars, headshots] = await Promise.all([
    Promise.all(players.map((p) => loadRemoteImage(p.avatarUrl))),
    Promise.all(players.map((p) => loadHeadshots(p.drivers))),
  ]);

  const canvas = createCanvas(WIDTH, height);
  const ctx = canvas.getContext('2d');
  drawBackground(ctx, WIDTH, height, ACCENT);
  drawHeader(ctx, WIDTH, ACCENT, `F1 QUINIELA ${season}`, 'Quiniela', "Points scored by each player's drivers");
  drawPodium(
    ctx,
    WIDTH,
    floor,
    ACCENT,
    players.slice(0, 3).map((p, i) => ({ name: p.name, value: pts(p.total), rank: p.rank, image: avatars[i] })),
  );

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = ACCENT;
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillText('BREAKDOWN', 40, breakdownTop + 20);

  let y = breakdownTop + 50;
  const chipWidth = (WIDTH - 80 - CHIP_GAP * (CHIP_COLUMNS - 1)) / CHIP_COLUMNS;
  players.forEach((player, i) => {
    const mid = y + 30;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText(`#${player.rank}`, 40, mid);
    drawAvatar(ctx, avatars[i], 135, mid, 56, { fallbackText: initial(player.name) });
    ctx.textAlign = 'right';
    ctx.fillStyle = ACCENT;
    ctx.font = `bold 32px ${FONT}`;
    const total = pts(player.total);
    ctx.fillText(total, WIDTH - 40, mid);
    const totalWidth = ctx.measureText(total).width;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fitText(ctx, player.name, WIDTH - 40 - totalWidth - 30 - 180), 180, mid);

    player.drivers.forEach((driver, d) => {
      const col = d % CHIP_COLUMNS;
      const row = Math.floor(d / CHIP_COLUMNS);
      drawDriverChip(ctx, driver, headshots[i][d], 40 + col * (chipWidth + CHIP_GAP), y + 76 + row * (CHIP_HEIGHT + CHIP_GAP), chipWidth);
    });
    if (!player.drivers.length) {
      ctx.fillStyle = MUTED;
      ctx.font = `italic 22px ${FONT}`;
      ctx.fillText('No drivers picked', 40, y + 76 + CHIP_HEIGHT / 2);
    }

    y += blockHeight(player);
    if (i < players.length - 1) {
      ctx.fillStyle = '#2a2a3a';
      ctx.fillRect(40, y - 16, WIDTH - 80, 2);
    }
  });

  return canvas.encode('png');
};

/** /quiniela user:@x: one player's card with a row per driver. */
export const renderQuinielaPlayer = async (player: QuinielaPlayer, playerCount: number, season: number) => {
  const rowHeight = 100;
  const listTop = 420;
  const height = listTop + Math.max(1, player.drivers.length) * rowHeight + 30;

  const [avatar, headshots] = await Promise.all([loadRemoteImage(player.avatarUrl), loadHeadshots(player.drivers)]);

  const canvas = createCanvas(WIDTH, height);
  const ctx = canvas.getContext('2d');
  drawBackground(ctx, WIDTH, height, ACCENT);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = ACCENT;
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillText(`F1 QUINIELA ${season}`, WIDTH / 2, 70);
  drawAvatar(ctx, avatar, WIDTH / 2, 175, 150, { fallbackText: initial(player.name), ring: ACCENT });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 56px ${FONT}`;
  ctx.fillText(fitText(ctx, player.name, WIDTH - 80), WIDTH / 2, 320);
  ctx.fillStyle = ACCENT;
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(`${pts(player.total)} · #${player.rank} of ${playerCount}`, WIDTH / 2, 372);

  if (!player.drivers.length) {
    ctx.fillStyle = MUTED;
    ctx.font = `italic 28px ${FONT}`;
    ctx.fillText('No drivers picked', WIDTH / 2, listTop + 50);
  }

  player.drivers.forEach((driver, i) => {
    const y = listTop + i * rowHeight;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.beginPath();
    ctx.roundRect(40, y, WIDTH - 80, rowHeight - 12, 12);
    ctx.fill();
    ctx.fillStyle = teamColor(driver);
    ctx.beginPath();
    ctx.roundRect(40, y, 8, rowHeight - 12, [12, 0, 0, 12]);
    ctx.fill();

    const mid = y + (rowHeight - 12) / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    ctx.font = `bold 32px ${FONT}`;
    ctx.fillText(`P${driver.position}`, 72, mid);
    drawAvatar(ctx, headshots[i], 200, mid, 68, { fallbackText: String(driver.driverNumber), background: teamColor(driver) });

    ctx.textAlign = 'right';
    ctx.fillStyle = ACCENT;
    ctx.font = `bold 32px ${FONT}`;
    const points = pts(driver.points);
    ctx.fillText(points, WIDTH - 70, mid);
    const pointsWidth = ctx.measureText(points).width;

    const textWidth = WIDTH - 70 - pointsWidth - 30 - 252;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText(fitText(ctx, driver.name, textWidth), 252, mid - 2);
    ctx.fillStyle = MUTED;
    ctx.font = `22px ${FONT}`;
    ctx.fillText(fitText(ctx, `#${driver.driverNumber} · ${driver.team}`, textWidth), 252, mid + 28);
  });

  return canvas.encode('png');
};
