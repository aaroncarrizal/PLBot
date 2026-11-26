// Reads the server's message history for one year into the WrappedMessage collection.
//
//   bun run backfill            this year
//   bun run backfill 2025       another year
//   bun run backfill --fresh    forget saved progress and re-read everything
//
// Progress is saved per channel, so an interrupted run picks up where it stopped.
// Re-reading is safe: messages are keyed by id, so nothing is counted twice.
import {
  AnyThreadChannel,
  ChannelType,
  Events,
  Client,
  GatewayIntentBits,
  GuildBasedChannel,
  Message,
  NonThreadGuildBasedChannel,
  PermissionFlagsBits,
  SnowflakeUtil,
  TextBasedChannel,
} from 'discord.js';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import connectDB from './database';
import { WrappedBackfillState } from '../models/wrappedMessage';
import { isTrackable, saveMessages } from '../wrapped/record';
import { currentWrappedYear } from '../services/wrappedService';
dotenv.config();

const { TOKEN, GUILD_ID } = process.env;
if (!TOKEN || !GUILD_ID) throw new Error('Missing TOKEN or GUILD_ID in environment variables');

const args = process.argv.slice(2);
const fresh = args.includes('--fresh');
const year = Number(args.find((a) => /^\d{4}$/.test(a)) ?? currentWrappedYear());

// A day of slack on each side; the stats filter by the exact local-time year.
const yearStart = Date.UTC(year - 1, 11, 31);
const yearEnd = Date.UTC(year + 1, 0, 2);

type ReadableChannel = GuildBasedChannel & TextBasedChannel;

const canRead = (channel: GuildBasedChannel) => {
  const perms = channel.permissionsFor(channel.guild.members.me!);
  return !!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]);
};

const collectThreads = async (channels: GuildBasedChannel[]) => {
  const threads = new Map<string, AnyThreadChannel>();
  const guild = channels[0]?.guild;
  if (!guild) return threads;

  for (const t of (await guild.channels.fetchActiveThreads()).threads.values()) threads.set(t.id, t);

  const parents = channels.filter(
    (c) =>
      c.type === ChannelType.GuildText ||
      c.type === ChannelType.GuildAnnouncement ||
      c.type === ChannelType.GuildForum ||
      c.type === ChannelType.GuildMedia,
  );
  for (const parent of parents) {
    if (!('threads' in parent) || !canRead(parent)) continue;
    for (const type of ['public', 'private'] as const) {
      let before: number | undefined;
      try {
        while (true) {
          const page = await parent.threads.fetchArchived({ type, before, limit: 100 });
          for (const t of page.threads.values()) {
            // Archived before the year began: nothing to read
            if ((t.archiveTimestamp ?? 0) >= yearStart) threads.set(t.id, t);
          }
          const last = page.threads.last();
          if (!page.hasMore || !last?.archiveTimestamp || last.archiveTimestamp < yearStart) break;
          before = last.archiveTimestamp;
        }
      } catch {
        // Private archived threads need Manage Threads; skip what we can't list
      }
    }
  }
  return threads;
};

const backfillChannel = async (channel: ReadableChannel) => {
  let state = await WrappedBackfillState.findOne({ channelId: channel.id, year });
  if (state?.done) return 0;
  if (!state) state = await WrappedBackfillState.create({ channelId: channel.id, year });

  let before = state.beforeId ?? (yearEnd < Date.now() ? SnowflakeUtil.generate({ timestamp: yearEnd }).toString() : undefined);
  let saved = 0;

  while (true) {
    const batch = await channel.messages.fetch({ limit: 100, before, cache: false });
    const inYear = [...batch.values()].filter(
      (m): m is Message<true> => m.createdTimestamp >= yearStart && m.createdTimestamp < yearEnd && isTrackable(m),
    );
    await saveMessages(inYear);
    saved += inYear.length;

    const oldest = batch.last();
    const finished = batch.size < 100 || !oldest || oldest.createdTimestamp < yearStart;
    state.beforeId = oldest?.id ?? before ?? null;
    state.done = finished;
    await state.save();
    if (finished) return saved;
    before = oldest.id;
  }
};

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

client.once(Events.ClientReady, async () => {
  try {
    if (fresh) await WrappedBackfillState.deleteMany({ year });

    const guild = await client.guilds.fetch(GUILD_ID);
    await guild.members.fetchMe();
    const channels = [...(await guild.channels.fetch()).values()].filter((c): c is NonThreadGuildBasedChannel => !!c);
    const threads = await collectThreads(channels);

    const targets = [...channels, ...threads.values()].filter(
      (c): c is ReadableChannel => c.isTextBased() && canRead(c),
    );
    console.log(`Backfilling ${year} for ${guild.name}: ${targets.length} channels and threads`);

    let total = 0;
    for (const [i, channel] of targets.entries()) {
      try {
        const saved = await backfillChannel(channel);
        total += saved;
        console.log(`[${i + 1}/${targets.length}] #${channel.name}: ${saved} messages`);
      } catch (error) {
        console.error(`[${i + 1}/${targets.length}] #${channel.name}: failed, will retry next run`, error);
      }
    }
    console.log(`Done: ${total} messages saved`);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await client.destroy();
    await mongoose.disconnect();
  }
});

(async () => {
  await connectDB();
  await client.login(TOKEN);
})();
