import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  escapeMarkdown,
} from 'discord.js';
import { categories, WrappedCategory } from '../wrapped/categories';
import { currentWrappedYear, getWrapped, LeaderboardEntry, WrappedResults } from '../services/wrappedService';
import { renderPodium } from '../wrapped/renderPodium';

// While testing in a real server, every reply is visible only to whoever ran the command.
const EPHEMERAL = MessageFlags.Ephemeral;
const PAGE_SIZE = 20;

const fmt = (entry: LeaderboardEntry, category: WrappedCategory) =>
  `${entry.value.toLocaleString('en-US')} ${category.unit}`;

const name = (entry: LeaderboardEntry) => escapeMarkdown(entry.displayName);

const overviewEmbed = (results: WrappedResults, year: number) => {
  const embed = new EmbedBuilder().setTitle(`Server Wrapped ${year}`);
  for (const category of categories) {
    const entries = results.get(category.id)!;
    const winners = entries.filter((e) => e.rank === 1 && e.value > 0);
    const line = winners.length
      ? `${winners.slice(0, 3).map(name).join(', ')}${winners.length > 3 ? ` +${winners.length - 3}` : ''} - ${fmt(winners[0], category)}`
      : 'Nobody yet';
    embed.addFields({ name: category.name, value: `*${category.blurb}*\n${line}` });
  }
  return embed.setFooter({ text: 'Use /wrapped category:<name> for the full leaderboard' });
};

// Rendered images live as long as the results they were drawn from (see the cache in wrappedService)
const podiumCache = new WeakMap<LeaderboardEntry[], Promise<Buffer>>();
const PODIUM_FILE = 'wrapped-podium.png';

const podiumImage = (entries: LeaderboardEntry[], category: WrappedCategory, year: number) => {
  let image = podiumCache.get(entries);
  if (!image) {
    image = renderPodium(category, entries, year);
    image.catch(() => podiumCache.delete(entries));
    podiumCache.set(entries, image);
  }
  return image;
};

const leaderboardView = async (results: WrappedResults, category: WrappedCategory, year: number, page: number) => {
  const entries = results.get(category.id)!;
  const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  page = Math.min(Math.max(0, page), pages - 1);

  const lines = entries
    .slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
    .map((e) => `\`#${e.rank}\` **${name(e)}** - ${fmt(e, category)}`);

  const embed = new EmbedBuilder()
    .setTitle(`${category.name} - Wrapped ${year}`)
    .setDescription(`*${category.blurb}*\n\n${lines.join('\n') || 'No members found'}`)
    .setFooter({ text: `Page ${page + 1}/${pages} · ${entries.length} members` });

  const id = (p: number) => `wrapped:page:${category.id}:${year}:${p}`;
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(id(page - 1)).setLabel('◀').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
    new ButtonBuilder().setCustomId(id(page + 1)).setLabel('▶').setStyle(ButtonStyle.Secondary).setDisabled(page >= pages - 1),
  );

  // Two embeds so the podium image sits above the full list
  const imageEmbed = new EmbedBuilder().setImage(`attachment://${PODIUM_FILE}`);
  const file = new AttachmentBuilder(await podiumImage(entries, category, year), { name: PODIUM_FILE });

  return {
    embeds: [imageEmbed, embed],
    files: [file],
    attachments: [],
    components: pages > 1 ? [row] : [],
  };
};

const userEmbed = (results: WrappedResults, userId: string, year: number) => {
  const embed = new EmbedBuilder();
  let displayName: string | undefined;
  for (const category of categories) {
    const entries = results.get(category.id)!;
    const entry = entries.find((e) => e.userId === userId);
    if (!entry) return null;
    displayName = entry.displayName;
    embed.addFields({ name: category.name, value: `#${entry.rank} of ${entries.length} - ${fmt(entry, category)}`, inline: true });
  }
  return embed.setTitle(`${escapeMarkdown(displayName ?? 'Unknown')}'s Wrapped ${year}`);
};

export default {
  data: new SlashCommandBuilder()
    .setName('wrapped')
    .setDescription("This year's server wrapped")
    .setDMPermission(false)
    .addStringOption((option) =>
      option
        .setName('category')
        .setDescription('Show the full leaderboard for one category')
        .setRequired(false)
        .addChoices(...categories.map((c) => ({ name: c.name, value: c.id }))),
    )
    .addUserOption((option) =>
      option.setName('user').setDescription("Show one person's wrapped").setRequired(false),
    )
    .addIntegerOption((option) =>
      option.setName('year').setDescription('Defaults to this year').setRequired(false).setMinValue(2015),
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    await interaction.deferReply({ flags: EPHEMERAL });
    try {
      if (!interaction.inCachedGuild()) {
        await interaction.editReply('This command only works in a server.');
        return;
      }
      const year = interaction.options.getInteger('year') ?? currentWrappedYear();
      const categoryId = interaction.options.getString('category');
      const user = interaction.options.getUser('user');
      const results = await getWrapped(interaction.guild, year);

      if (user) {
        const embed = userEmbed(results, user.id, year);
        if (!embed) {
          await interaction.editReply(`${escapeMarkdown(user.username)} isn't a member of this server (or is a bot).`);
          return;
        }
        await interaction.editReply({ embeds: [embed.setThumbnail(user.displayAvatarURL())] });
      } else if (categoryId) {
        const category = categories.find((c) => c.id === categoryId)!;
        await interaction.editReply(await leaderboardView(results, category, year, 0));
      } else {
        await interaction.editReply({ embeds: [overviewEmbed(results, year)] });
      }
    } catch (error) {
      console.error(error);
      await interaction.editReply('Wrapped broke. Check the bot logs.');
    }
  },

  async handleButton(interaction: ButtonInteraction) {
    const [, action, categoryId, yearText, pageText] = interaction.customId.split(':');
    const category = categories.find((c) => c.id === categoryId);
    if (action !== 'page' || !category || !interaction.inCachedGuild()) return;
    // Recomputing can take longer than Discord's 3 second limit once the cache expires
    await interaction.deferUpdate();
    try {
      const results = await getWrapped(interaction.guild, Number(yearText));
      await interaction.editReply(await leaderboardView(results, category, Number(yearText), Number(pageText)));
    } catch (error) {
      console.error(error);
      await interaction.followUp({ content: 'Wrapped broke. Check the bot logs.', flags: EPHEMERAL });
    }
  },
};
