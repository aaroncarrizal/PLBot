import { SlashCommandBuilder, ChatInputCommandInteraction, AttachmentBuilder, MessageFlags } from 'discord.js';
import { getSeasonProgress } from '../api/OpenF1/getSeasonProgress';
import User from '../models/user';
import { ChartPlayer, renderQuinielaChart } from '../utils/OpenF1/renderQuinielaChart';
import { getDiscordProfile } from '../utils/discordProfile';

// While testing in a real server, replies are visible only to whoever ran the command.
const EPHEMERAL = MessageFlags.Ephemeral;

export default {
  data: new SlashCommandBuilder()
    .setName('quiniela-season')
    .setDescription("Chart of each quiniela player's points across the season"),
  async execute(interaction: ChatInputCommandInteraction) {
    await interaction.deferReply({ flags: EPHEMERAL });

    try {
      const season = new Date().getFullYear();
      const [weekends, allUsers] = await Promise.all([getSeasonProgress(season), User.find({})]);
      if (!weekends.some(w => w.standings)) {
        await interaction.editReply(`No ${season} results yet.`);
        return;
      }

      // Each player's total after every weekend: the sum of their drivers' championship points
      const players: ChartPlayer[] = await Promise.all(allUsers.map(async dbUser => ({
        ...(await getDiscordProfile(interaction, dbUser.discordId, dbUser.username)),
        points: weekends.map(w =>
          w.standings ? dbUser.drivers.reduce((sum, driver) => sum + (w.standings!.get(driver) ?? 0), 0) : null),
      })));

      // Leader first, so colors follow the current order
      const latest = (p: ChartPlayer) => [...p.points].reverse().find(v => v !== null) ?? 0;
      players.sort((a, b) => latest(b) - latest(a));

      const image = await renderQuinielaChart(weekends, players, season);
      await interaction.editReply({ files: [new AttachmentBuilder(image, { name: 'quiniela-season.png' })] });
    } catch (error) {
      console.error(error);
      await interaction.editReply('Your quiniela is fucked up my boy.');
    }
  },
};
