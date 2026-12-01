// Всё, что можно, собираем статически при деплое.
export const prerender = true;
// 'always' — adapter-static пишет blog/index.html, а не blog.html.
// Без этого GitHub Pages отдаёт 404 на адреса со слэшем (/blog/, /admin/).
export const trailingSlash = 'always';

// Один раз на всё приложение: модульный код layout выполняется и при сборке,
// и при старте в браузере. Страницам больше не нужен cms.initLoader(config).
import config from '$lib/cms-config.js';
import { initLoader } from '$lib/git-cms/loader.js';

initLoader(config);
