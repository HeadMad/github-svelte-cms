import adapter from '@sveltejs/adapter-static';

/**
 * base — подпапка, в которой живёт сайт.
 * В GitHub Actions для проект-сайта (<user>.github.io/<repo>/) это '/<repo>',
 * для пользовательского сайта (<user>.github.io) и локально — ''.
 */
const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? '';
const isUserSite = repoName.endsWith('.github.io');
const base = process.env.GITHUB_ACTIONS && !isUserSite && repoName ? `/${repoName}` : '';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  kit: {
    // relative: false — ссылки собираются абсолютными с учётом base.
    // Так они одинаково работают в корне домена и в подпапке GitHub Pages.
    paths: { base, relative: false },
    adapter: adapter({
      pages: 'build',
      assets: 'build',
      // SPA-оболочка для GitHub Pages. Все наши страницы пререндерены в <path>/index.html,
      // поэтому 404.html нужен только для адресов без завершающего слэша (/admin, /article)
      // и для опечаток в URL: Pages отдаёт этот файл, клиентский роутер SvelteKit
      // дорисовывает нужную страницу (или +error.svelte) без перезагрузки.
      fallback: '404.html',
      precompress: false,
      strict: true
    })
  }
};

export default config;
