// Всё, что можно, собираем статически при деплое.
export const prerender = true;
// 'always' — adapter-static пишет blog/index.html, а не blog.html.
// Без этого GitHub Pages отдаёт 404 на адреса со слэшем (/blog/, /admin/).
export const trailingSlash = 'always';
