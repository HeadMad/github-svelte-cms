// Тесты загрузчика: адресация, options.fetch, фолбэк на raw.githubusercontent.com, fresh, автоопределение owner/repo.
// Запуск: node test/loader.test.js
import { register } from 'node:module';

register('./hooks/app-paths-hook.mjs', import.meta.url);

// Имитируем браузер ДО загрузки модуля: isServer вычисляется при импорте.
const location = { hostname: 'headmad.github.io', pathname: '/github-svelte-cms/' };
globalThis.window = { location };

const loader = await import('../src/lib/git-cms/loader.js');

let failed = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`}`);
};
const truthy = (name, v) => eq(name, Boolean(v), true);

const config = {
  github: {
    owner: 'HeadMad',
    repo: 'github-svelte-cms',
    branch: 'main',
    dataDir: 'static/data',
    mediaDir: 'static/media',
    publicMediaUrl: '/media'
  },
  collections: {
    blog: { type: 'folder', indexFields: ['title', 'date'], fields: [] },
    settings: { type: 'single', fields: [] }
  }
};
loader.initLoader(config);

const RAW = 'https://raw.githubusercontent.com/HeadMad/github-svelte-cms/main/static/data';
const SITE = '/github-svelte-cms/data';

/** Подменяет fetch: `route(url)` возвращает { status, body } или бросает ошибку. */
function fakeFetch(route) {
  const calls = [];
  const fn = async (url) => {
    calls.push(String(url));
    const r = route(String(url));
    if (r instanceof Error) throw r;
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: { 'content-type': 'application/json' }
    });
  };
  return { fn, calls };
}

/** Фейковый глобальный fetch, который не должен вызываться (проверка, что используется opts.fetch). */
const trapFetch = async () => {
  throw new Error('globalThis.fetch не должен вызываться');
};

const setLocation = (hostname, pathname) => {
  window.location = { hostname, pathname };
};
setLocation('headmad.github.io', '/github-svelte-cms/');

/* ---------------- адресация и определение репозитория ---------------- */

eq('resolveRepo: явный конфиг', loader.resolveRepo(config), {
  owner: 'HeadMad',
  repo: 'github-svelte-cms',
  branch: 'main'
});

eq('resolveRepo: автоопределение из <owner>.github.io/<repo>', loader.resolveRepo({ github: {}, collections: {} }), {
  owner: 'headmad',
  repo: 'github-svelte-cms',
  branch: 'main'
});

setLocation('docs.example.com', '/');
eq(
  'resolveRepo: кастомный домен без конфига — ничего не угадываем',
  loader.resolveRepo({ github: {}, collections: {} }),
  { owner: '', repo: '', branch: 'main' }
);
setLocation('headmad.github.io', '/github-svelte-cms/');

eq(
  'resolveRepo: частичный конфиг — owner из конфига, repo из пути',
  loader.resolveRepo({ github: { owner: 'Someone' }, collections: {} }),
  { owner: 'Someone', repo: 'github-svelte-cms', branch: 'main' }
);

eq('rawUrl: адрес raw.githubusercontent.com', loader.rawUrl('blog/x.json'), `${RAW}/blog/x.json`);

eq('publicUrl: артефакт Pages с base', loader.publicUrl('blog/x.json'), `${SITE}/blog/x.json`);
eq('publicUrl: слэш в начале не дублируется', loader.publicUrl('/settings.json'), `${SITE}/settings.json`);

eq('withBase: локальный путь получает base', loader.withBase('/media/a.png'), '/github-svelte-cms/media/a.png');
eq('withBase: внешний URL не меняется', loader.withBase('https://cdn.example/a.png'), 'https://cdn.example/a.png');
eq('withBase: protocol-relative не меняется', loader.withBase('//cdn.example/a.png'), '//cdn.example/a.png');
eq('withBase: data: не меняется', loader.withBase('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
eq('withBase: пустое значение', loader.withBase(''), '');

/* ---------------- чтение: options.fetch и фолбэк ---------------- */

{
  const { fn, calls } = fakeFetch(() => ({ body: { title: 'Первая' } }));
  const item = await loader.getItem('blog', 'first', { fetch: fn });
  eq('getItem: данные из артефакта сайта', item, { title: 'Первая' });
  eq('getItem: запрос идёт на артефакт Pages', calls, [`${SITE}/blog/first.json`]);
}

{
  // Строгая проверка фолбэка: opts.fetch видит оба запроса
  const { fn, calls } = fakeFetch((url) =>
    url.startsWith(RAW) ? { body: { title: 'Из репо' } } : { status: 404 }
  );
  const data = await loader.getItem('blog', 'first', { fetch: fn });
  eq('404 на сайте → данные из raw (через opts.fetch)', data, { title: 'Из репо' });
  eq('фолбэк: первый запрос — сайт', calls[0], `${SITE}/blog/first.json`);
  truthy('фолбэк: второй запрос — raw с ?t=', calls[1]?.startsWith(`${RAW}/blog/first.json?t=`));
}

{
  const { fn, calls } = fakeFetch((url) =>
    url.startsWith(RAW) ? { body: { title: 'Свежая' } } : { body: { title: 'Артефакт' } }
  );
  const data = await loader.getItem('blog', 'first', { fetch: fn, fresh: true });
  eq('fresh: данные из репозитория', data, { title: 'Свежая' });
  eq('fresh: сайт не запрашивается вообще', calls.length, 1);
  truthy('fresh: запрос на raw с ?t=', calls[0].startsWith(`${RAW}/blog/first.json?t=`));
}

{
  const { fn, calls } = fakeFetch(() => ({ status: 500 }));
  const data = await loader.getItem('blog', 'first', { fetch: fn });
  eq('500 на сайте → null и без фолбэка', data, null);
  eq('500: только один запрос', calls.length, 1);
}

{
  const { fn, calls } = fakeFetch((url) =>
    url.startsWith(RAW) ? { body: { title: 'Из репо' } } : new TypeError('network down')
  );
  const data = await loader.getItem('blog', 'first', { fetch: fn });
  eq('сеть недоступна на сайте → фолбэк на raw', data, { title: 'Из репо' });
  eq('сеть: два запроса', calls.length, 2);
}

{
  const { fn } = fakeFetch(() => ({ status: 404 }));
  const data = await loader.getItem('blog', 'missing', { fetch: fn, fresh: true });
  eq('и сайт, и raw дают 404 → null', data, null);
}

{
  const { fn, calls } = fakeFetch(() => ({ body: { siteName: 'Тест' } }));
  const data = await loader.getItem('settings', { fetch: fn });
  eq('single: getItem(name, { fetch })', data, { siteName: 'Тест' });
  eq('single: путь settings.json', calls, [`${SITE}/settings.json`]);
}

{
  const { fn, calls } = fakeFetch(() => ({ body: [{ slug: 'a', title: 'A' }] }));
  const list = await loader.getCollection('blog', { fetch: fn });
  eq('getCollection: возвращает index.json', list, [{ slug: 'a', title: 'A' }]);
  eq('getCollection: путь index.json', calls, [`${SITE}/blog/index.json`]);
}

{
  // В браузере без index.json коллекция пустая (сканирования папки нет)
  const { fn } = fakeFetch(() => ({ status: 404 }));
  const list = await loader.getCollection('blog', { fetch: fn, fresh: true });
  eq('getCollection: нет index.json в браузере → []', list, []);
}

{
  const { fn } = fakeFetch(() => ({ body: {} }));
  let err = null;
  try {
    await loader.getItem('blog', '', { fetch: fn });
  } catch (e) {
    err = e;
  }
  truthy('folder без slug → понятная ошибка', err?.message.includes('нужен slug'));
}

{
  let err = null;
  try {
    await loader.getItem('nope', 'x', { fetch: trapFetch });
  } catch (e) {
    err = e;
  }
  truthy('неизвестная коллекция → ошибка', err?.message.includes('не описана'));
}

{
  // opts.fetch имеет приоритет над globalThis.fetch
  globalThis.fetch = trapFetch;
  const { fn } = fakeFetch(() => ({ body: { ok: 1 } }));
  const data = await loader.getItem('blog', 'x', { fetch: fn });
  eq('opts.fetch важнее globalThis.fetch', data, { ok: 1 });
}

console.log(failed === 0 ? '\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' : `\nПРОВАЛЕНО: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
