// Третий режим рендеринга — динамика через 404-фолбэк GitHub Pages.
//
// prerender = false снимает страницу с предсборки: в артефакт она не попадает.
// Запрос на /blog/live/<slug>/ не находит каталога в артефакте, Pages отдаёт
// 404.html (это fallback из svelte.config.js), а клиентский роутер SvelteKit
// дорисовывает нужный маршрут и забирает JSON из репозитория.
//
// ssr = false обязателен: сборка статическая, отрендерить HTML на сервере некому.
export const prerender = false;
export const ssr = false;
// Как и у остальных страниц: на Pages адрес без слэша — это другой путь.
export const trailingSlash = 'always';
