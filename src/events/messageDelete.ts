import { Events, Message, PartialMessage } from 'discord.js';
import WrappedMessage from '../models/wrappedMessage';

export default {
  name: Events.MessageDelete,
  async execute(message: Message | PartialMessage) {
    try {
      await WrappedMessage.deleteOne({ messageId: message.id });
    } catch (error) {
      console.error('wrapped: failed to delete message', error);
    }
  },
};
