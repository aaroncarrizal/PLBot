import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  Guild,
  MessageFlags,
  SlashCommandBuilder,
  escapeMarkdown,
} from 'discord.js';
import { categories, WrappedCategory } from '../wrapped/categories';
import {
  currentWrappedYear,
  daysUntilWrapped,
  getWrapped,
  getWrappedStats,
  isWrappedOpen,
  LeaderboardEntry,
  WRAPPED_OPENS,
  WrappedResults,
  WrappedStats,
} from '../services/wrappedService';
import { renderCategorySlide, renderCover } from '../wrapped/renderSlides';
import { renderUserCard } from '../wrapped/renderUserCard';
import { renderTeaser } from '../wrapped/renderTeaser';
import { renderPodium } from '../wrapped/renderPodium';

// Error notices are shown only to whoever hit them; everything else is public.
const EPHEMERAL = MessageFlags.Ephemeral;
const PAGE_SIZE = 20;

const fmt = (entry: LeaderboardEntry, category: WrappedCategory) =>
  `${entry.value.toLocaleString('en-US')} ${category.unit}`;

const name = (entry: LeaderboardEntry) => escapeMarkdown(entry.displayName);

// The general /wrapped: a cover slide, then one slide per category.
// Discord allows 10 attachments per message, so the slides are sent in batches.
const MAX_FILES = 10;
const slidesCache = new WeakMap<WrappedResults, Promise<Buffer[]>>();

const overviewSlides = (results: WrappedResults, stats: WrappedStats, guild: Guild, year: number) => {
  let slides = slidesCache.get(results);
  if (!slides) {
    const slideCount = categories.length + 1;
    slides = Promise.all([
      renderCover({ guildName: guild.name, guildIconUrl: guild.iconURL({ extension: 'png', size: 256 }), year, stats, slideCount }),
      ...categories.map((c, i) => renderCategorySlide(c, results.get(c.id)!, year, i + 2, slideCount)),
    ]);
    slides.catch(() => slidesCache.delete(results));
    slidesCache.set(results, slides);
  }
  return slides;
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

// User cards live as long as the results they were drawn from
const userCardCache = new WeakMap<WrappedResults, Map<string, Promise<Buffer | null>>>();

const userCard = (results: WrappedResults, userId: string, year: number) => {
  let cards = userCardCache.get(results);
  if (!cards) userCardCache.set(results, (cards = new Map()));
  let card = cards.get(userId);
  if (!card) {
    card = renderUserCard(results, userId, year);
    card.catch(() => cards.delete(userId));
    cards.set(userId, card);
  }
  return card;
};

// The teaser only changes once a day (the countdown), so keep the latest one
let teaserCache: { key: string; image: Promise<Buffer> } | null = null;

const teaserImage = () => {
  const year = currentWrappedYear();
  const days = daysUntilWrapped();
  const key = `${year}:${days}`;
  if (teaserCache?.key !== key) {
    const image = renderTeaser(year, days, `December ${WRAPPED_OPENS.day}, ${year}`);
    image.catch(() => (teaserCache = null));
    teaserCache = { key, image };
  }
  return teaserCache.image;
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
    if (!isWrappedOpen(interaction.user.id)) {
      await interaction.deferReply();
      try {
        const teaser = await teaserImage();
        await interaction.editReply({ files: [new AttachmentBuilder(teaser, { name: 'wrapped-soon.png' })] });
      } catch (error) {
        console.error(error);
        await interaction.editReply(`Wrapped ${currentWrappedYear()} drops on December ${WRAPPED_OPENS.day}.`);
      }
      return;
    }
    await interaction.deferReply();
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
        const card = await userCard(results, user.id, year);
        if (!card) {
          await interaction.editReply(`${escapeMarkdown(user.username)} isn't a member of this server (or is a bot).`);
          return;
        }
        await interaction.editReply({ files: [new AttachmentBuilder(card, { name: 'wrapped-user.png' })] });
      } else if (categoryId) {
        const category = categories.find((c) => c.id === categoryId)!;
        await interaction.editReply(await leaderboardView(results, category, year, 0));
      } else {
        const slides = await overviewSlides(results, await getWrappedStats(interaction.guild, year), interaction.guild, year);
        const files = slides.map((slide, i) => new AttachmentBuilder(slide, { name: `wrapped-${String(i + 1).padStart(2, '0')}.png` }));
        await interaction.editReply({
          content: 'Open an image and swipe through. `/wrapped category:<name>` shows a full leaderboard.',
          files: files.slice(0, MAX_FILES),
        });
        for (let i = MAX_FILES; i < files.length; i += MAX_FILES) {
          await interaction.followUp({ files: files.slice(i, i + MAX_FILES) });
        }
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
    if (!isWrappedOpen(interaction.user.id)) {
      await interaction.reply({
        content: `Wrapped ${currentWrappedYear()} drops on December ${WRAPPED_OPENS.day}. No peeking.`,
        flags: EPHEMERAL,
      });
      return;
    }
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
