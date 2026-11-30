// Страница статьи читает JSON на клиенте по ?slug=…, поэтому правки из админки
// видны сразу, без пересборки сайта.
export const prerender = true;
export const ssr = false;
