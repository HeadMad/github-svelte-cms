import { cms } from '$lib/git-cms/index.js';
import config from '../../../cms.config.js';

cms.initLoader(config);

export const prerender = true;

export async function load() {
  const posts = await cms.getCollection('blog');

  const items = (posts ?? [])
    .slice()
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));

  return { posts: items };
}
