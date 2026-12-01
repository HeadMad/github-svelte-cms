// Проверка чистых функций CMS без сети.
import { encodeBase64, decodeBase64, resolveRole } from '../src/lib/git-cms/github.js';
import {
  findOrphanedMedia,
  slugify,
  validate,
  normalizeRecord,
  sortByDateDesc,
  safeFileName
} from '../src/lib/git-cms/utils.js';

let failed = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) {
    failed++;
    console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
  } else console.log(`ok   ${name}`);
};

// base64: кириллица, эмодзи, переводы строк
const samples = ['Привет, мир!', 'Ёжик 🦔 и «кавычки»', 'line1\nline2\tend', '', '1234567890'.repeat(50)];
for (const text of samples) {
  eq(`base64 roundtrip: ${JSON.stringify(text.slice(0, 18))}`, decodeBase64(encodeBase64(text)), text);
}

// точное совпадение с Buffer (совместимость с GitHub API)
const rus = 'Тест: ёЁ №1 — «тире»';
eq('base64 == Buffer', encodeBase64(rus), Buffer.from(rus, 'utf8').toString('base64'));

// slugify
eq('slugify ru', slugify('Привет, мир!'), 'privet-mir');
eq('slugify смесь', slugify('Svelte 5: руны (runes)'), 'svelte-5-runy-runes');
eq('slugify пусто', slugify('!!!'), '');

// безопасные имена файлов
eq('safeFileName', safeFileName('Моя картинка.PNG'), 'moya-kartinka.png');
eq('safeFileName без расширения', safeFileName('фото'), 'foto');

// валидация
const schema = {
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'count', type: 'number' },
    { name: 'status', type: 'select', options: ['draft', 'live'] }
  ]
};
eq('validate: обязательное', validate(schema, { title: '' }).ok, false);
eq('validate: ок', validate(schema, { title: 'a' }).ok, true);
eq('validate: число', validate(schema, { title: 'a', count: 'abc' }).errors.count, 'Должно быть числом');
eq('validate: select', validate(schema, { title: 'a', status: 'zzz' }).errors.status, 'Недопустимое значение');

// нормализация: служебные поля сохраняются, пустое число → null
eq(
  'normalizeRecord',
  normalizeRecord(schema, { title: '  Привет  ', count: '', extra: 'x' }, { legacy: 'keep' }),
  { legacy: 'keep', title: 'Привет', count: null, status: '' }
);

// сортировка
eq(
  'sortByDateDesc',
  sortByDateDesc([{ date: '2024-01-01' }, { date: '2026-05-05' }, {}]).map((i) => i.date ?? 'none'),
  ['2026-05-05', '2024-01-01', 'none']
);

// роли
eq('role admin', resolveRole({ admin: true, push: true, pull: true }, true), 'admin');
eq('role editor', resolveRole({ push: true, pull: true }, false), 'editor');
eq('role author', resolveRole({ push: true, pull: true }, true), 'author');
eq('role viewer', resolveRole({ pull: true }, false), 'viewer');
eq('role none', resolveRole({}, false), 'none');

/* ----------------------- markdown: рендер и очистка ----------------------- */

const md = await import('../src/lib/git-cms/markdown.js');

// обычная разметка проходит
eq('md h2', md.renderMarkdown('## Заголовок'), '<h2>Заголовок</h2>\n');
eq('md bold', md.renderMarkdown('**жирный**'), '<p><strong>жирный</strong></p>\n');
eq('md inline code', md.renderMarkdown('`cms.initLoader(config)`'), '<p><code>cms.initLoader(config)</code></p>\n');
eq('md empty', md.renderMarkdown('   '), '');

// XSS не проходит
const attacks = {
  script: '<script>alert(1)</script>',
  onerror: '<img src=x onerror="alert(1)">',
  ontag: '<p onclick="steal()">click</p>',
  jsHref: '[x](javascript:alert(1))',
  dataHref: '[x](data:text/html;base64,PHNjcmlwdD4=)',
  iframe: '<iframe src="https://evil.example"></iframe>',
  style: '<style>body{display:none}</style>',
  svgOnload: '<svg onload="alert(1)"></svg>'
};
for (const [name, payload] of Object.entries(attacks)) {
  const html = md.renderMarkdown(payload).toLowerCase();
  const bad =
    html.includes('<script') ||
    html.includes('javascript:') ||
    html.includes('data:text/html') ||
    html.includes('onerror') ||
    html.includes('onload') ||
    html.includes('onclick') ||
    html.includes('<iframe') ||
    html.includes('<style');
  eq(`md strips ${name}`, bad, false);
}

// ссылки и картинки разрешены
eq('md keeps https link', md.renderMarkdown('[сайт](https://example.com)'), '<p><a href="https://example.com">сайт</a></p>\n');
eq('md keeps image', md.renderMarkdown('![alt](/media/1.png)'), '<p><img src="/media/1.png" alt="alt"></p>\n');

// markdownToText — плоский текст для <title> и meta
eq('toText strips md', md.markdownToText('## Заголовок\n**текст** [ссылка](https://a.b)'), 'Заголовок текст ссылка');
eq('toText limit', md.markdownToText('один два три четыре пять', 9), 'один два…');
eq('escapeHtml', md.escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');

// Неиспользуемые медиафайлы (orphaned media)
const mediaFiles = [
  { name: 'cover.png', path: 'static/media/cover.png' },
  { name: 'zabroshennoe.jpg', path: 'static/media/zabroshennoe.jpg' },
  { name: 'кириллица.png', path: 'static/media/кириллица.png' }
];
const contentTexts = [
  JSON.stringify({ title: 'A', cover: '/media/cover.png' }),
  JSON.stringify({ title: 'B', body: '![img](/media/%D0%BA%D0%B8%D1%80%D0%B8%D0%BB%D0%BB%D0%B8%D1%86%D0%B0.png)' })
];
eq(
  'orphan media: найден только неиспользуемый файл',
  findOrphanedMedia(mediaFiles, contentTexts).map((f) => f.name),
  ['zabroshennoe.jpg']
);
eq(
  'orphan media: вложенный путь в JSON',
  findOrphanedMedia(
    [{ name: 'a.png' }, { name: 'b.png' }],
    ['{"cover":"https://cdn.example/media/a.png?w=800"}']
  ).map((f) => f.name),
  ['b.png']
);
eq(
  'orphan media: пустая медиатека',
  findOrphanedMedia([], ['{"a":1}']),
  []
);
eq(
  'orphan media: ссылки нет вообще',
  findOrphanedMedia([{ name: 'x.webp' }], ['{"title":"без картинок"}']).map((f) => f.name),
  ['x.webp']
);
eq(
  'orphan media: своя папка медиа',
  findOrphanedMedia([{ name: 'p.png' }], ['{"img":"/uploads/p.png"}'], { publicMediaUrl: '/uploads' }),
  []
);

console.log(failed === 0 ? '\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' : `\nПРОВАЛЕНО: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
