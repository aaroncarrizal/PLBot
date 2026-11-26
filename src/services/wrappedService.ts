import { Guild } from 'discord.js';
import WrappedMessage from '../models/wrappedMessage';
import { categories, WrappedCategory, WrappedMessageData } from '../wrapped/categories';

/** Timezone used for year boundaries, days (streaks) and hours (Goblin Hours). */
export const WRAPPED_TZ = process.env.WRAPPED_TZ || 'America/Mexico_City';

const CACHE_MS = 5 * 60 * 1000;

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  value: number;
  rank: number;
}

/** Per category: every present, non-bot member, best first. */
export type WrappedResults = Map<string, LeaderboardEntry[]>;

/** Server-wide numbers for the year. */
export interface WrappedStats {
  totalMessages: number;
  /** People who sent at least one message, including ones who have since left */
  posters: number;
  /** Busiest day as a UTC midnight date standing for the local calendar day */
  busiestDay: { date: Date; messages: number } | null;
  topChannel: { channelId: string; name: string | null; messages: number } | null;
}

const cache = new Map<string, { at: number; results: WrappedResults; stats: WrappedStats }>();

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WRAPPED_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
  weekday: 'short',
});

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const localParts = (date: Date) => {
  const parts: Record<string, string> = {};
  for (const p of partsFormatter.formatToParts(date)) parts[p.type] = p.value;
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    year,
    month,
    day,
    hour: Number(parts.hour),
    weekday: WEEKDAYS.indexOf(parts.weekday),
    dayNumber: Date.UTC(year, month - 1, day) / 86_400_000,
  };
};

const longestStreak = (days: Set<number>) => {
  const sorted = [...days].sort((a, b) => a - b);
  let best = 0;
  let current = 0;
  for (let i = 0; i < sorted.length; i++) {
    current = i > 0 && sorted[i] === sorted[i - 1] + 1 ? current + 1 : 1;
    best = Math.max(best, current);
  }
  return best;
};

const increment = <K>(map: Map<K, number>, key: K, amount = 1) => map.set(key, (map.get(key) ?? 0) + amount);

const largest = <K>(map: Map<K, number>) => {
  let best: [K, number] | null = null;
  for (const entry of map) if (!best || entry[1] > best[1]) best = entry;
  return best;
};

/** Raw scores per category and server-wide counts, from one pass over the year's messages. */
const computeScores = async (guildId: string, year: number) => {
  const scores = new Map<string, Map<string, number>>(categories.map((c) => [c.id, new Map()]));
  const daysByUser = new Map<string, Set<number>>();
  const messagesByDay = new Map<number, number>();
  const messagesByChannel = new Map<string, number>();
  // For average categories: running [sum, count] per user
  const averages = new Map<string, Map<string, [number, number]>>(
    categories.filter((c) => c.kind === 'average').map((c) => [c.id, new Map()]),
  );
  let totalMessages = 0;

  // A day of slack on each side, then filter by the local-time year.
  const cursor = WrappedMessage.find(
    {
      guildId,
      createdAt: { $gte: new Date(Date.UTC(year - 1, 11, 31)), $lt: new Date(Date.UTC(year + 1, 0, 2)) },
    },
    { userId: 1, channelId: 1, createdAt: 1, content: 1, attachments: 1, mentions: 1, replyToUserId: 1, reactionCount: 1 },
  )
    .lean<(WrappedMessageData & { createdAt: Date; channelId: string })[]>()
    .cursor();

  for await (const msg of cursor) {
    const local = localParts(msg.createdAt);
    if (local.year !== year) continue;

    totalMessages++;
    increment(messagesByDay, local.dayNumber);
    increment(messagesByChannel, msg.channelId);

    const ctx = { hour: local.hour, weekday: local.weekday };
    for (const category of categories) {
      if (category.kind === 'credit') {
        const categoryScores = scores.get(category.id)!;
        for (const [userId, amount] of category.credit(msg, ctx)) increment(categoryScores, userId, amount);
      } else if (category.kind === 'average') {
        const amount = category.measure(msg);
        if (amount === null) continue;
        const sums = averages.get(category.id)!;
        const current = sums.get(msg.userId) ?? [0, 0];
        sums.set(msg.userId, [current[0] + amount, current[1] + 1]);
      }
    }

    let days = daysByUser.get(msg.userId);
    if (!days) daysByUser.set(msg.userId, (days = new Set()));
    days.add(local.dayNumber);
  }

  for (const category of categories) {
    const categoryScores = scores.get(category.id)!;
    if (category.kind === 'streak') {
      for (const [userId, days] of daysByUser) categoryScores.set(userId, longestStreak(days));
    } else if (category.kind === 'average') {
      for (const [userId, [sum, count]] of averages.get(category.id)!) {
        if (count >= category.minMessages) categoryScores.set(userId, Math.round(sum / count));
      }
    }
  }

  const busiestDay = largest(messagesByDay);
  const topChannel = largest(messagesByChannel);
  return {
    scores,
    totalMessages,
    posters: daysByUser.size,
    busiestDay: busiestDay ? { date: new Date(busiestDay[0] * 86_400_000), messages: busiestDay[1] } : null,
    topChannel: topChannel ? { channelId: topChannel[0], messages: topChannel[1] } : null,
  };
};

type Member = { userId: string; displayName: string; avatarUrl: string };

const rank = (scores: Map<string, number>, members: Member[]) => {
  const entries = members
    .map((m) => ({ ...m, value: scores.get(m.userId) ?? 0, rank: 0 }))
    .sort((a, b) => b.value - a.value || a.displayName.localeCompare(b.displayName));
  // Ties share a rank: 1, 1, 3
  entries.forEach((e, i) => {
    e.rank = i > 0 && e.value === entries[i - 1].value ? entries[i - 1].rank : i + 1;
  });
  return entries;
};

const load = async (guild: Guild, year: number) => {
  const key = `${guild.id}:${year}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit;

  const [{ scores, ...counts }, fetchedMembers] = await Promise.all([computeScores(guild.id, year), guild.members.fetch()]);
  const members = [...fetchedMembers.values()]
    .filter((m) => !m.user.bot)
    .map((m): Member => ({
      userId: m.id,
      displayName: m.displayName,
      avatarUrl: m.displayAvatarURL({ extension: 'png', size: 256 }),
    }));

  const results: WrappedResults = new Map(
    categories.map((c: WrappedCategory) => [c.id, rank(scores.get(c.id)!, members)]),
  );
  const stats: WrappedStats = {
    ...counts,
    topChannel: counts.topChannel && {
      ...counts.topChannel,
      name: guild.channels.cache.get(counts.topChannel.channelId)?.name ?? null,
    },
  };
  const entry = { at: Date.now(), results, stats };
  cache.set(key, entry);
  return entry;
};

export const getWrapped = async (guild: Guild, year: number): Promise<WrappedResults> => (await load(guild, year)).results;

export const getWrappedStats = async (guild: Guild, year: number): Promise<WrappedStats> => (await load(guild, year)).stats;

export const currentWrappedYear = () => localParts(new Date()).year;

/** /wrapped opens on this day each year, in the server's timezone. */
export const WRAPPED_OPENS = { month: 12, day: 14 };

/** User IDs that can use /wrapped before it opens, for testing (WRAPPED_TESTERS, comma-separated). */
const TESTERS = new Set((process.env.WRAPPED_TESTERS ?? '').split(',').map((id) => id.trim()).filter(Boolean));

/** Whole days from today (server timezone) until this year's opening day; 0 or less once it's open. */
export const daysUntilWrapped = (now = new Date()) => {
  const { year, dayNumber } = localParts(now);
  return Date.UTC(year, WRAPPED_OPENS.month - 1, WRAPPED_OPENS.day) / 86_400_000 - dayNumber;
};

export const isWrappedOpen = (userId: string, now = new Date()) => {
  if (TESTERS.has(userId)) return true;
  const { month, day } = localParts(now);
  return month > WRAPPED_OPENS.month || (month === WRAPPED_OPENS.month && day >= WRAPPED_OPENS.day);
};
