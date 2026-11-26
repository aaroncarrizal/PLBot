import { SlashCommandBuilder, ChatInputCommandInteraction, AttachmentBuilder, MessageFlags, escapeMarkdown } from 'discord.js';
import { getCurrentDriverStandings } from '../api/OpenF1/getCurrentDriverStandings';
import { formatDriverStandings } from '../utils/OpenF1/formatDriverStandings';
import User from '../models/user';
import { QuinielaPlayer, renderQuinielaLeaderboard, renderQuinielaPlayer } from '../utils/OpenF1/renderQuinielaImage';
import { sharedRanks } from '../utils/images/canvasKit';

// While testing in a real server, replies are visible only to whoever ran the command.
const EPHEMERAL = MessageFlags.Ephemeral;

export default {
  data: new SlashCommandBuilder()
    .setName('quiniela')
    .setDescription('Gets the status of the F1 quiniela')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('The user to get the quiniela for')
        .setRequired(false)),
  async execute(interaction: ChatInputCommandInteraction) {
    await interaction.deferReply({ flags: EPHEMERAL });

    try {
      const targetUser = interaction.options.getUser('user');
      const driverStandings = await getCurrentDriverStandings();
      const formattedDriverStandings = await formatDriverStandings(driverStandings, driverStandings[0].session_key);
      const season = new Date().getFullYear();

      // Everyone's totals, best first, so a single player's card can show their rank too
      const allUsers = await User.find({});
      const scored = allUsers
        .map(dbUser => {
          const drivers = formattedDriverStandings.filter(driver => dbUser.drivers.includes(driver.driverNumber));
          return { dbUser, drivers, total: drivers.reduce((acc, driver) => acc + driver.points, 0) };
        })
        .sort((a, b) => b.total - a.total);
      const ranks = sharedRanks(scored.map(s => s.total));

      // Prefer server nickname and avatar, fall back to the stored username
      const players: (QuinielaPlayer & { discordId: string })[] = await Promise.all(scored.map(async (s, i) => {
        const member = await interaction.guild?.members.fetch(s.dbUser.discordId).catch(() => null);
        const user = member?.user ?? await interaction.client.users.fetch(s.dbUser.discordId).catch(() => null);
        return {
          discordId: s.dbUser.discordId,
          name: member?.displayName ?? user?.displayName ?? s.dbUser.username,
          avatarUrl: (member ?? user)?.displayAvatarURL({ extension: 'png', size: 256 }),
          total: s.total,
          rank: ranks[i],
          drivers: s.drivers,
        };
      }));

      if (targetUser) {
        const player = players.find(p => p.discordId === targetUser.id);
        if (!player) {
          await interaction.editReply(`${escapeMarkdown(targetUser.username)} isn't in the quiniela.`);
          return;
        }
        const image = await renderQuinielaPlayer(player, players.length, season);
        await interaction.editReply({ files: [new AttachmentBuilder(image, { name: 'quiniela.png' })] });
      } else {
        const image = await renderQuinielaLeaderboard(players, season);
        await interaction.editReply({ files: [new AttachmentBuilder(image, { name: 'quiniela.png' })] });
      }
    } catch (error) {
      console.error(error);
      await interaction.editReply('Your quiniela is fucked up my boy.');
    }
  },
};
