import { Client, GatewayIntentBits, Partials } from 'discord.js';
import fs from 'fs';
import path from 'path';

import connectDB from './utils/database';
import dotenv from 'dotenv';
dotenv.config();

const TOKEN = process.env.TOKEN;

if (!TOKEN) {
  throw new Error('Missing TOKEN in environment variables');
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.MessageContent, // privileged: enable in the developer portal
    GatewayIntentBits.GuildMessageReactions,
    //GatewayIntentBits.GuildIntegrations,
    GatewayIntentBits.GuildMessages,
    //GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMembers, // privileged: enable in the developer portal
    //GatewayIntentBits.GuildVoiceStates,
    //GatewayIntentBits.AutoModerationExecution,
  ],
  // Lets reaction, edit and delete events fire for messages sent before the bot started
  partials: [Partials.Message, Partials.Channel, Partials.Reaction],
});

// Dynamically read event files
const eventFiles = fs
  .readdirSync(path.join(__dirname, 'events'))
  .filter((file) => file.endsWith('.ts') || file.endsWith('.js'));

(async () => {
  for (const file of eventFiles) {
    const filePath = path.join(__dirname, 'events', file);
    const module = await import(filePath);
    const event = module.default;
    if (event.once) {
      client.once(event.name, (...args) => event.execute(...args, client));
    } else {
      client.on(event.name, (...args) => event.execute(...args, client));
    }
  }

  await connectDB(); //db connect

  await client.login(TOKEN);
})();
