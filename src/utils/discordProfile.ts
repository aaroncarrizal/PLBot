import { Interaction } from 'discord.js';

/** Server nickname and avatar for a user, falling back to their global profile, then to `fallbackName`. */
export const getDiscordProfile = async (interaction: Interaction, discordId: string, fallbackName: string) => {
  const member = await interaction.guild?.members.fetch(discordId).catch(() => null);
  const user = member?.user ?? (await interaction.client.users.fetch(discordId).catch(() => null));
  return {
    name: member?.displayName ?? user?.displayName ?? fallbackName,
    avatarUrl: (member ?? user)?.displayAvatarURL({ extension: 'png', size: 256 }),
  };
};
