import { Events, MessageReaction, PartialMessageReaction } from 'discord.js';
import WrappedMessage from '../models/wrappedMessage';

export default {
  name: Events.MessageReactionRemove,
  async execute(reaction: MessageReaction | PartialMessageReaction) {
    try {
      await WrappedMessage.updateOne(
        { messageId: reaction.message.id, reactionCount: { $gt: 0 } },
        { $inc: { reactionCount: -1 } },
      );
    } catch (error) {
      console.error('wrapped: failed to uncount reaction', error);
    }
  },
};
