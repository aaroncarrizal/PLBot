import { Events, Message, PartialMessage } from 'discord.js';
import { isTrackable, saveMessages } from '../wrapped/record';

export default {
  name: Events.MessageUpdate,
  async execute(_old: Message | PartialMessage, updated: Message | PartialMessage) {
    try {
      const message = updated.partial ? await updated.fetch() : updated;
      if (!isTrackable(message)) return;
      await saveMessages([message]);
    } catch (error) {
      console.error('wrapped: failed to update message', error);
    }
  },
};
