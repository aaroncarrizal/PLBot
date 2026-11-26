// Every /wrapped category lives here. To add one, add an entry to `categories`.
//
// - Word categories: use `word(...)`. Matches whole words, any capitalization,
//   and every occurrence in a message counts.
// - Other categories: give a `credit` function that, for one message, returns
//   which users get points and how many. Stored message text means new
//   categories apply to the whole year without re-scanning Discord.
// - The one exception is `streak`, which is computed across days, not per message.

export interface WrappedMessageData {
  userId: string;
  content: string;
  attachments: number;
  mentions: string[];
  replyToUserId?: string | null;
  reactionCount: number;
}

export interface MessageContext {
  /** Hour of day (0-23) in the server's timezone */
  hour: number;
}

export type Credit = [userId: string, amount: number];

interface BaseCategory {
  id: string;
  name: string;
  blurb: string;
  /** Shown after the number, e.g. "123 messages" */
  unit: string;
}

export interface CreditCategory extends BaseCategory {
  kind: 'credit';
  credit: (msg: WrappedMessageData, ctx: MessageContext) => Credit[];
}

export interface StreakCategory extends BaseCategory {
  kind: 'streak';
}

export type WrappedCategory = CreditCategory | StreakCategory;

/** A category won by whoever says `pattern` the most. The pattern must have the g flag. */
const word = (id: string, name: string, blurb: string, unit: string, pattern: RegExp): CreditCategory => {
  if (!pattern.global) throw new Error(`Pattern for ${id} needs the g flag`);
  return {
    id,
    name,
    blurb,
    unit,
    kind: 'credit',
    credit: (msg) => {
      const hits = msg.content.match(pattern)?.length ?? 0;
      return hits ? [[msg.userId, hits]] : [];
    },
  };
};

export const categories: WrappedCategory[] = [
  {
    id: 'yapper',
    name: 'The Yapper',
    blurb: 'Could not stop typing',
    unit: 'messages',
    kind: 'credit',
    credit: (msg) => [[msg.userId, 1]],
  },
  {
    id: 'clout-goblin',
    name: 'Certified Clout Goblin',
    blurb: 'Most reactions received',
    unit: 'reactions',
    kind: 'credit',
    credit: (msg) => (msg.reactionCount ? [[msg.userId, msg.reactionCount]] : []),
  },
  {
    id: 'meme-dealer',
    name: 'Meme Dealer',
    blurb: 'Most images and attachments posted',
    unit: 'attachments',
    kind: 'credit',
    credit: (msg) => (msg.attachments ? [[msg.userId, msg.attachments]] : []),
  },
  {
    id: 'ping-magnet',
    name: 'Ping Magnet',
    blurb: 'Most @-mentioned',
    unit: 'pings',
    kind: 'credit',
    credit: (msg) => msg.mentions.filter((id) => id !== msg.userId).map((id): Credit => [id, 1]),
  },
  {
    id: 'main-character',
    name: 'Main Character',
    blurb: 'Most replied to',
    unit: 'replies',
    kind: 'credit',
    credit: (msg) =>
      msg.replyToUserId && msg.replyToUserId !== msg.userId ? [[msg.replyToUserId, 1]] : [],
  },
  {
    id: 'touch-grass-never',
    name: 'Touch Grass Never',
    blurb: 'Longest run of days in a row with a message',
    unit: 'days',
    kind: 'streak',
  },
  {
    id: 'goblin-hours',
    name: 'Goblin Hours',
    blurb: 'Most messages between 12am and 5am',
    unit: 'messages',
    kind: 'credit',
    credit: (msg, ctx) => (ctx.hour < 5 ? [[msg.userId, 1]] : []),
  },
  word('huhman', 'Huhman', 'Said "huh" the most', 'huhs', /\bhu+h+\b/gi),
  word('chillman', 'Chillman', 'Said "chill" the most', 'chills', /\bchi+l+\b/gi),
  word('saxman', 'Saxman', 'Said "sax" the most', 'saxes', /\bsa+x+\b/gi),
  word('alchman', 'Alchman', 'Said "alch" the most', 'alchs', /\ba+l+c+h+\b/gi),
];

// Discord allows at most 25 choices on a slash command option.
if (categories.length > 25) {
  throw new Error('More than 25 wrapped categories: switch the category option to autocomplete');
}
const ids = new Set(categories.map((c) => c.id));
if (ids.size !== categories.length) throw new Error('Duplicate wrapped category id');
