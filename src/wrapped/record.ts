import { Message } from 'discord.js';
import WrappedMessage from '../models/wrappedMessage';

/** Should this message count toward /wrapped? */
export const isTrackable = (message: Message): message is Message<true> =>
  message.inGuild() && !message.author.bot && !message.webhookId && !message.system;

const toRecord = (message: Message<true>) => ({
  messageId: message.id,
  guildId: message.guildId,
  channelId: message.channelId,
  userId: message.author.id,
  createdAt: message.createdAt,
  content: message.content.toLowerCase(),
  attachments: message.attachments.size,
  mentions: [...message.mentions.users.filter((u) => !u.bot).keys()],
  replyToUserId: message.mentions.repliedUser?.id ?? null,
  reactionCount: message.reactions.cache.reduce((sum, r) => sum + r.count, 0),
});

/** Insert or refresh messages. Safe to call repeatedly with the same messages. */
export const saveMessages = async (messages: Message<true>[]) => {
  if (!messages.length) return;
  await WrappedMessage.bulkWrite(
    messages.map((m) => {
      const record = toRecord(m);
      return {
        updateOne: {
          filter: { messageId: record.messageId },
          update: { $set: record },
          upsert: true,
        },
      };
    }),
    { ordered: false },
  );
};
