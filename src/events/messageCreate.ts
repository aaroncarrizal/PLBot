import { Events, Message } from 'discord.js';
import { isTrackable, saveMessages } from '../wrapped/record';

export default {
  name: Events.MessageCreate,
  async execute(message: Message) {
    if (!isTrackable(message)) return;
    try {
      await saveMessages([message]);
    } catch (error) {
      console.error('wrapped: failed to save message', error);
    }
  },
};
