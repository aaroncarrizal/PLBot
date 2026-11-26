import { Image, loadImage, SKRSContext2D } from '@napi-rs/canvas';

// Shared drawing helpers for the bot's images (/wrapped podiums, /quiniela).

export const FONT = '"Noto Sans", "DejaVu Sans", "Liberation Sans", "Noto Color Emoji", sans-serif';
export const MUTED = '#a7a7b8';
export const MEDALS = ['#f5c518', '#c0c7d1', '#cd7f32'];

const imageCache = new Map<string, Promise<Image | null>>();

/** Fetch and decode an image, cached by URL. Resolves to null if it can't be loaded. */
export const loadRemoteImage = (url: string | undefined | null) => {
  if (!url) return Promise.resolve(null);
  let pending = imageCache.get(url);
  if (!pending) {
    pending = fetch(url, { signal: AbortSignal.timeout(5000) })
      .then(async (res) => (res.ok ? loadImage(Buffer.from(await res.arrayBuffer())) : null))
      .catch(() => null);
    pending.then((img) => img ?? imageCache.delete(url)); // retry failures next time
    imageCache.set(url, pending);
  }
  return pending;
};

/** Cut text with "…" so it fits in maxWidth with the current font. */
export const fitText = (ctx: SKRSContext2D, text: string, maxWidth: number) => {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
};

/** Set `bold {size}px` font, shrinking the size (down to minSize) until text fits maxWidth. */
export const setFittingFont = (ctx: SKRSContext2D, text: string, maxWidth: number, size: number, minSize: number, weight = 'bold') => {
  let current = size;
  ctx.font = `${weight} ${current}px ${FONT}`;
  while (current > minSize && ctx.measureText(text).width > maxWidth) {
    current -= 2;
    ctx.font = `${weight} ${current}px ${FONT}`;
  }
  return current;
};

/** A version of a hex color that reads on a dark background: dark colors are mixed toward white. */
export const readableOnDark = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (luminance >= 0.45) return hex;
  const mix = Math.min(0.6, (0.45 - luminance) * 1.6 + 0.2);
  const lift = (c: number) => Math.round(c + (255 - c) * mix);
  return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
};

export interface AvatarOptions {
  /** Shown when the image is missing */
  fallbackText: string;
  /** Ring color around the circle */
  ring?: string;
  /** Fill behind the image (for transparent images such as driver headshots) */
  background?: string;
}

/** A circular picture centered on (cx, cy). */
export const drawAvatar = (ctx: SKRSContext2D, img: Image | null, cx: number, cy: number, size: number, opts: AvatarOptions) => {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = opts.background ?? '#3a3a4a';
  ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
  if (img) {
    // Cover: crop the image to a square from its top center (keeps faces in headshots)
    const side = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - side) / 2, 0, side, side, cx - size / 2, cy - size / 2, size, size);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(size * (opts.fallbackText.length > 1 ? 0.3 : 0.45))}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.fallbackText, cx, cy);
  }
  ctx.restore();
  if (opts.ring) {
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2 + 3, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = opts.ring;
    ctx.stroke();
  }
};

/** Dark gradient background with an accent stripe across the top. */
export const drawBackground = (ctx: SKRSContext2D, width: number, height: number, accent: string) => {
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#191428');
  bg.addColorStop(1, '#09090f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 12);
};

/** Small accent line, big title, muted subtitle, centered. Ends around y = 200. */
export const drawHeader = (ctx: SKRSContext2D, width: number, accent: string, kicker: string, title: string, subtitle: string) => {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = accent;
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillText(kicker, width / 2, 70);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 68px ${FONT}`;
  ctx.fillText(fitText(ctx, title, width - 80), width / 2, 150);
  ctx.fillStyle = MUTED;
  ctx.font = `italic 28px ${FONT}`;
  ctx.fillText(fitText(ctx, subtitle, width - 80), width / 2, 195);
};

export interface PodiumPlace {
  name: string;
  value: string;
  rank: number;
  image: Image | null;
}

const PODIUM_STEPS = [
  { avatar: 170, height: 230, offset: 0 }, // 1st, center
  { avatar: 140, height: 170, offset: -300 }, // 2nd, left
  { avatar: 140, height: 125, offset: 300 }, // 3rd, right
];

/** Gold, silver and bronze podium for up to 3 places, standing on y = floor. Needs ~520px above floor. */
export const drawPodium = (ctx: SKRSContext2D, width: number, floor: number, accent: string, places: PodiumPlace[]) => {
  PODIUM_STEPS.forEach((step, i) => {
    const place = places[i];
    const cx = width / 2 + step.offset;
    const top = floor - step.height;

    ctx.fillStyle = MEDALS[i];
    ctx.beginPath();
    ctx.roundRect(cx - 130, top, 260, step.height, [14, 14, 0, 0]);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.font = `bold ${i === 0 ? 110 : 90}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(place?.rank ?? i + 1), cx, top + step.height / 2 + 38);

    if (!place) return;
    drawAvatar(ctx, place.image, cx, top - 120 - step.avatar / 2, step.avatar, {
      fallbackText: place.name.charAt(0).toUpperCase(),
      ring: MEDALS[i],
    });
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${i === 0 ? 34 : 30}px ${FONT}`;
    ctx.fillText(fitText(ctx, place.name, 280), cx, top - 62);
    ctx.fillStyle = accent;
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillText(place.value, cx, top - 24);
  });
  ctx.fillStyle = '#2a2a3a';
  ctx.fillRect(40, floor, width - 80, 6);
};

/** Ranks with ties sharing a place: 1, 1, 3 (input must be sorted best first). */
export const sharedRanks = (values: number[]) => {
  const ranks: number[] = [];
  values.forEach((v, i) => ranks.push(i > 0 && v === values[i - 1] ? ranks[i - 1] : i + 1));
  return ranks;
};
