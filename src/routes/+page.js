import { cms } from '$lib/git-cms/index.js';

export const prerender = true;

// fetch из load() обязателен: глобальный fetch SvelteKit не умеет
// отслеживать и ругается предупреждением при пререндере.
export async function load({ fetch }) {
  const [settings, posts] = await Promise.all([
    cms.getItem('settings', { fetch }),
    cms.getCollection('blog', { fetch })
  ]);

  const items = (posts ?? [])
    .slice()
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));

  return {
    settings: settings ?? null,
    featured: items.filter((p) => p.featured).slice(0, 3),
    total: items.length
  };
}
