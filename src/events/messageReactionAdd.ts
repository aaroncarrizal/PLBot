import { Events, MessageReaction, PartialMessageReaction } from 'discord.js';
import WrappedMessage from '../models/wrappedMessage';

export default {
  name: Events.MessageReactionAdd,
  async execute(reaction: MessageReaction | PartialMessageReaction) {
    try {
      await WrappedMessage.updateOne({ messageId: reaction.message.id }, { $inc: { reactionCount: 1 } });
    } catch (error) {
      console.error('wrapped: failed to count reaction', error);
    }
  },
};
