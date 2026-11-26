import { categories, WrappedCategory } from './categories';

// One accent color per category, cycling in list order. Shared by every /wrapped image.
const ACCENTS = ['#1ed760', '#ff4632', '#f573a0', '#ffc864', '#4100f5', '#2d46b9', '#ff6437', '#509bf5', '#cdf564', '#b49bc8', '#f037a5', '#2dd4bf', '#ff9f43', '#e8115b', '#a78bfa', '#f9e04b'];

export const categoryAccent = (category: WrappedCategory) =>
  ACCENTS[Math.max(0, categories.indexOf(category)) % ACCENTS.length];
