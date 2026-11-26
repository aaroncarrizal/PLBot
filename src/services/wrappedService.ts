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

const cache = new Map<string, { at: number; results: WrappedResults }>();

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: WRAPPED_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

const localParts = (date: Date) => {
  const parts: Record<string, string> = {};
  for (const p of partsFormatter.formatToParts(date)) parts[p.type] = p.value;
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    year,
    hour: Number(parts.hour),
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

/** Raw scores per category, from one pass over the year's messages. */
const computeScores = async (guildId: string, year: number) => {
  const scores = new Map<string, Map<string, number>>(categories.map((c) => [c.id, new Map()]));
  const daysByUser = new Map<string, Set<number>>();

  // A day of slack on each side, then filter by the local-time year.
  const cursor = WrappedMessage.find(
    {
      guildId,
      createdAt: { $gte: new Date(Date.UTC(year - 1, 11, 31)), $lt: new Date(Date.UTC(year + 1, 0, 2)) },
    },
    { userId: 1, createdAt: 1, content: 1, attachments: 1, mentions: 1, replyToUserId: 1, reactionCount: 1 },
  )
    .lean<(WrappedMessageData & { createdAt: Date })[]>()
    .cursor();

  for await (const msg of cursor) {
    const local = localParts(msg.createdAt);
    if (local.year !== year) continue;

    for (const category of categories) {
      if (category.kind !== 'credit') continue;
      const categoryScores = scores.get(category.id)!;
      for (const [userId, amount] of category.credit(msg, { hour: local.hour })) {
        categoryScores.set(userId, (categoryScores.get(userId) ?? 0) + amount);
      }
    }

    let days = daysByUser.get(msg.userId);
    if (!days) daysByUser.set(msg.userId, (days = new Set()));
    days.add(local.dayNumber);
  }

  for (const category of categories) {
    if (category.kind !== 'streak') continue;
    const categoryScores = scores.get(category.id)!;
    for (const [userId, days] of daysByUser) categoryScores.set(userId, longestStreak(days));
  }

  return scores;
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

export const getWrapped = async (guild: Guild, year: number): Promise<WrappedResults> => {
  const key = `${guild.id}:${year}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.results;

  const [scores, fetchedMembers] = await Promise.all([computeScores(guild.id, year), guild.members.fetch()]);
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
  cache.set(key, { at: Date.now(), results });
  return results;
};

export const currentWrappedYear = () => localParts(new Date()).year;
