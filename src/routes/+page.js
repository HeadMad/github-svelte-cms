import { cms } from '$lib/git-cms/index.js';
import config from '../../cms.config.js';

cms.initLoader(config);

export const prerender = true;

export async function load() {
  const [settings, posts] = await Promise.all([cms.getItem('settings'), cms.getCollection('blog')]);

  const items = (posts ?? [])
    .slice()
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));

  return {
    settings: settings ?? null,
    featured: items.filter((p) => p.featured).slice(0, 3),
    total: items.length
  };
}
