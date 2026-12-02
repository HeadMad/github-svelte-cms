// Тесты медиа-слоя: нарезка видео на чанки, слоты загрузки, галерея и видео в saveItem.
// Запуск: node test/media.test.js
import { register } from 'node:module';

register('./hooks/app-paths-hook.mjs', import.meta.url);

const { GitHubClient } = await import('../src/lib/git-cms/github.js');
const { saveItem } = await import('../src/lib/git-cms/actions.js');
const {
  PENDING_PREFIX,
  chunkName,
  findUnresolvedPending,
  formatBytes,
  isPending,
  parsePlaylist,
  pendingId,
  pendingSlot,
  planChunks,
  resolvePending,
  segmentName,
  videoKind
} = await import('../src/lib/git-cms/media.js');
const { isMediaEmpty, normalizeGallery, normalizeVideo, emptyVideo } = await import(
  '../src/lib/git-cms/utils.js'
);

let failed = 0;
let passed = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? passed++ : failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`}`);
};
const ok = (name, value) => eq(name, Boolean(value), true);
const throws = async (name, fn, fragment) => {
  try {
    await fn();
    failed++;
    console.log(`FAIL ${name} — ошибка не выброшена`);
  } catch (e) {
    const good = !fragment || String(e.message).includes(fragment);
    good ? passed++ : failed++;
    console.log(`${good ? 'ok  ' : 'FAIL'} ${name}${good ? '' : ` — «${e.message}»`}`);
  }
};

/* ------------------------------------------------------------------ */
/* Чанки                                                              */
/* ------------------------------------------------------------------ */

console.log('\n— planChunks —');
eq('ровно 3 куска по 4 байта', planChunks(12, 4).map((c) => c.size), [4, 4, 4]);
eq('последний кусок неполный', planChunks(10, 4).map((c) => c.size), [4, 4, 2]);
eq('смещения непрерывны', planChunks(10, 4).map((c) => [c.offset, c.end]), [
  [0, 4],
  [4, 8],
  [8, 10]
]);
eq('индексы по порядку', planChunks(10, 4).map((c) => c.index), [0, 1, 2]);
eq('файл меньше куска', planChunks(3, 8).map((c) => c.size), [3]);
eq('пустой файл', planChunks(0, 8), []);
eq('отрицательный размер не ломает', planChunks(-5, 8), []);
eq('нулевой размер куска = 1 байт', planChunks(2, 0).map((c) => c.size), [1, 1]);
eq('сумма кусков равна размеру', planChunks(1_000_003, 65_536).reduce((s, c) => s + c.size, 0), 1_000_003);
ok('8 МБ / 8 МБ → один кусок', planChunks(8 * 1024 * 1024, 8 * 1024 * 1024).length === 1);

console.log('\n— имена —');
eq('chunkName', chunkName(7), 'part-007.bin');
eq('chunkName 123', chunkName(123), 'part-123.bin');
eq('segmentName', segmentName(5), 'seg00005.m4s');
eq('segmentName 1234', segmentName(1234, 'ts'), 'seg01234.ts');

/* ------------------------------------------------------------------ */
/* Слоты                                                            */
/* ------------------------------------------------------------------ */

console.log('\n— слоты —');
ok('pendingSlot', pendingSlot('abc') === `${PENDING_PREFIX}abc`);
ok('isPending true', isPending('pending:x'));
ok('isPending false для URL', !isPending('/media/x.jpg'));
eq('pendingId', pendingId('pending:x'), 'x');
eq('pendingId для обычной строки', pendingId('/media/x.jpg'), '');

const urls = new Map([['a', '/media/1.jpg'], ['b', '/media/2.jpg']]);
eq(
  'resolvePending в массиве',
  resolvePending([{ src: 'pending:a' }, { src: '/media/keep.jpg' }, { src: 'pending:b' }], urls),
  [{ src: '/media/1.jpg' }, { src: '/media/keep.jpg' }, { src: '/media/2.jpg' }]
);
eq(
  'resolvePending в объекте и вложенности',
  resolvePending({ video: { src: 'pending:a', poster: 'pending:b' } }, urls),
  { video: { src: '/media/1.jpg', poster: '/media/2.jpg' } }
);
eq('resolvePending с простым объектом', resolvePending('pending:a', { a: '/x.jpg' }), '/x.jpg');
eq('неразрешённый слот остаётся', resolvePending('pending:zzz', urls), 'pending:zzz');
eq('нестроковые значения не трогаем', resolvePending([1, true, null], urls), [1, true, null]);

eq(
  'findUnresolvedPending находит остатки',
  findUnresolvedPending({ g: [{ src: 'pending:a' }, { src: '/a.jpg' }, { src: 'pending:q' }] }),
  ['pending:a', 'pending:q']
);
eq('findUnresolvedPending: пусто', findUnresolvedPending({ g: [{ src: '/a.jpg' }] }), []);

/* ------------------------------------------------------------------ */
/* Видео: тип и плейлист                                             */
/* ------------------------------------------------------------------ */

console.log('\n— videoKind —');
eq('mp4', videoKind('/media/a.mp4'), 'mp4');
eq('webm', videoKind('/media/a.webm'), 'webm');
eq('m3u8', videoKind('/media/v/playlist.m3u8'), 'hls');
eq('с query-строкой', videoKind('/media/a.mp4?t=123'), 'mp4');
eq('внешний домен', videoKind('https://cdn.example.com/a.mp4'), 'external');
eq('неизвестное расширение = mp4', videoKind('/media/a.xyz'), 'mp4');
eq('пусто', videoKind(''), '');
eq('null', videoKind(null), '');

console.log('\n— parsePlaylist —');
const playlist = [
  '#EXTM3U',
  '#EXT-X-VERSION:7',
  '#EXT-X-TARGETDURATION:4',
  '#EXT-X-MAP:URI="init.mp4"',
  '#EXTINF:4.0,',
  'seg00000.m4s',
  '#EXTINF:4.0,',
  'seg00001.m4s',
  '#EXT-X-ENDLIST'
].join('\n');
eq('сегменты найдены', parsePlaylist(playlist).segments, ['seg00000.m4s', 'seg00001.m4s']);
eq('master не помечен', parsePlaylist(playlist).isMaster, false);
eq(
  'master распознан',
  parsePlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nlow/index.m3u8').isMaster,
  true
);
eq('пустой плейлист', parsePlaylist('').segments, []);

console.log('\n— formatBytes —');
eq('байты', formatBytes(512), '512 Б');
eq('килобайты', formatBytes(2048), '2 КБ');
eq('мегабайты', formatBytes(5 * 1024 * 1024), '5.0 МБ');
eq('гигабайты', formatBytes(3 * 1024 * 1024 * 1024), '3.00 ГБ');

/* ------------------------------------------------------------------ */
/* Нормализация полей                                                */
/* ------------------------------------------------------------------ */

console.log('\n— normalizeGallery —');
eq(
  'строки превращаются в объекты',
  normalizeGallery(['/media/a.jpg', '/media/b.jpg']),
  [{ src: '/media/a.jpg' }, { src: '/media/b.jpg' }]
);
eq(
  'объекты сохраняют alt/thumb/размеры',
  normalizeGallery([{ src: '/m/a.jpg', alt: ' Подпись ', thumb: '/m/t.jpg', w: 800, h: 600, junk: 1 }]),
  [{ src: '/m/a.jpg', alt: 'Подпись', thumb: '/m/t.jpg', w: 800, h: 600 }]
);
eq('элементы без src отбрасываются', normalizeGallery([{ alt: 'нет файла' }, '/m/a.jpg']), [
  { src: '/m/a.jpg' }
]);
eq('не массив и не объект', normalizeGallery(null), []);
eq('пустой массив', normalizeGallery([]), []);

console.log('\n— normalizeVideo —');
eq('строка → объект', normalizeVideo('/media/a.mp4'), { src: '/media/a.mp4' });
eq('пустая строка → пустое видео', normalizeVideo(''), { src: '' });
eq('null → пустое видео', normalizeVideo(null), emptyVideo());
eq(
  'метаданные сохраняются',
  normalizeVideo({ src: '/m/p.m3u8', type: 'hls', chunks: 12, poster: '/m/p.jpg', duration: 61.4, width: 1920 }),
  { src: '/m/p.m3u8', type: 'hls', poster: '/m/p.jpg', duration: 61.4, width: 1920, chunks: 12 }
);

console.log('\n— isMediaEmpty —');
ok('пустая галерея', isMediaEmpty({ type: 'gallery' }, []));
ok('заполненная галерея', !isMediaEmpty({ type: 'gallery' }, [{ src: '/a.jpg' }]));
ok('видео без src', isMediaEmpty({ type: 'video' }, { src: '' }));
ok('видео с src', !isMediaEmpty({ type: 'video' }, { src: '/a.mp4' }));

/* ------------------------------------------------------------------ */
/* saveItem: галерея и видео                                         */
/* ------------------------------------------------------------------ */

console.log('\n— saveItem с галереей и видео —');

/** Минимальный фейковый GitHub: ветка, деревья, коммиты и блобы в памяти. */
function fakeGitHub(initialFiles = {}) {
  let seq = 0;
  const id = (p) => `${p}${++seq}`;
  const blobs = new Map(); // blob sha -> base64
  const trees = new Map(); // tree sha -> { path: blobSha }
  const commitTree = new Map(); // commit sha -> tree sha
  const heads = new Map(); // branch -> commit sha
  const events = { blobs: 0 };

  const root = id('c');
  const tree = id('t');
  const filled = {};
  for (const [path, text] of Object.entries(initialFiles)) {
    const sha = id('b');
    blobs.set(sha, Buffer.from(text, 'utf8').toString('base64'));
    filled[path] = sha;
  }
  trees.set(tree, filled);
  commitTree.set(root, tree);
  heads.set('main', root);

  const R = '/repos/o/r';

  const handle = async (path, { method = 'GET', body } = {}) => {
    const p = path.split('?')[0];

    if (p === R) {
      return { full_name: 'o/r', default_branch: 'main', permissions: { push: true }, private: false };
    }
    if (p === `${R}/branches/main/protection`) return null;

    const ref = p.match(new RegExp(`^${R}/git/ref/heads/(.+)$`));
    if (ref) {
      const sha = heads.get(ref[1]);
      return sha ? { object: { sha } } : null;
    }

    const commitGet = p.match(new RegExp(`^${R}/git/commits/(.+)$`));
    if (commitGet) {
      return { sha: commitGet[1], tree: { sha: commitTree.get(commitGet[1]) } };
    }

    if (method === 'POST' && p === `${R}/git/blobs`) {
      events.blobs++;
      const sha = id('b');
      blobs.set(sha, body.content);
      return { sha };
    }

    if (method === 'POST' && p === `${R}/git/trees`) {
      const base = { ...trees.get(body.base_tree) };
      for (const entry of body.tree) {
        if (entry.sha === null) delete base[entry.path];
        else base[entry.path] = entry.sha;
      }
      const sha = id('t');
      trees.set(sha, base);
      return { sha };
    }

    if (method === 'POST' && p === `${R}/git/commits`) {
      const sha = id('c');
      commitTree.set(sha, body.tree);
      return { sha };
    }

    const refPatch = p.match(new RegExp(`^${R}/git/refs/heads/(.+)$`));
    if (method === 'PATCH' && refPatch) {
      heads.set(refPatch[1], body.sha);
      return { object: { sha: body.sha } };
    }

    if (p.startsWith(`${R}/contents/`)) {
      const filePath = p.slice(`${R}/contents/`.length);
      const current = trees.get(commitTree.get(heads.get('main'))) ?? {};
      const sha = current[filePath];
      if (sha === undefined) return null;
      return { content: blobs.get(sha), sha: 'x', path: filePath };
    }

    throw new Error(`fakeGitHub: неожиданный запрос ${method} ${path}`);
  };

  class Client extends GitHubClient {
    constructor() {
      super({ token: 't', owner: 'o', repo: 'r', branch: 'main' });
    }
    request(path, opts) {
      return handle(path, opts);
    }
  }

  const currentTree = () => trees.get(commitTree.get(heads.get('main'))) ?? {};
  const text = (p) => {
    const sha = currentTree()[p];
    return sha === undefined ? undefined : Buffer.from(blobs.get(sha) ?? '', 'base64').toString('utf8');
  };

  return {
    client: new Client(),
    events,
    has: (p) => p in currentTree(),
    file: text,
    json: (p) => JSON.parse(text(p))
  };
}

const config = {
  github: {
    owner: 'o',
    repo: 'r',
    branch: 'main',
    dataDir: 'static/data',
    mediaDir: 'static/media',
    publicMediaUrl: '/media'
  },
  collections: {
    blog: {
      type: 'folder',
      label: 'Статьи',
      indexFields: ['title', 'date', 'slug', 'cover'],
      fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'slug', type: 'text' },
        { name: 'date', type: 'date', required: true },
        { name: 'cover', type: 'image' },
        { name: 'gallery', type: 'gallery' },
        { name: 'video', type: 'video' },
        { name: 'content', type: 'markdown', required: true }
      ]
    }
  }
};

const encoder = new TextEncoder();
const bytes = (s) => encoder.encode(s);

{
  const gh = fakeGitHub();
  const result = await saveItem({
    client: gh.client,
    config,
    collection: 'blog',
    values: {
      title: 'С галереей',
      date: '2026-12-01',
      content: 'текст',
      cover: '',
      gallery: [
        { src: '/media/old.jpg', alt: 'старое' },
        { src: pendingSlot('n1'), alt: 'новое первое' },
        { src: pendingSlot('n2'), alt: 'новое второе' }
      ],
      video: emptyVideo()
    },
    media: [
      { field: 'gallery', slot: 'n1', name: 'photo one.jpg', bytes: bytes('A') },
      { field: 'gallery', slot: 'n2', name: 'photo two.jpg', bytes: bytes('B') }
    ]
  });

  const record = gh.json('static/data/blog/s-galereey.json');
  eq('сохранение прошло', result.draft, false);
  eq('порядок фото сохранён', record.gallery.map((i) => i.alt), [
    'старое',
    'новое первое',
    'новое второе'
  ]);
  ok('первое фото осталось прежним', record.gallery[0].src === '/media/old.jpg');
  ok('слот n1 заменён на /media/…', /^\/media\/[a-z0-9]+-00-photo-one\.jpg$/.test(record.gallery[1].src));
  ok('слот n2 заменён на /media/…', /^\/media\/[a-z0-9]+-01-photo-two\.jpg$/.test(record.gallery[2].src));
  ok('обложка подставилась из галереи', record.cover === record.gallery[0].src);
  ok('файлы легли в mediaDir', gh.file('static/media/' + record.gallery[1].src.split('/').pop()) !== undefined);
  ok('в index.json попала обложка', gh.json('static/data/blog/index.json')[0].cover === record.cover);
}

{
  const gh = fakeGitHub();
  const segments = ['seg00000.m4s', 'seg00001.m4s', 'init.mp4'];
  await saveItem({
    client: gh.client,
    config,
    collection: 'blog',
    values: {
      title: 'С HLS',
      date: '2026-12-01',
      content: 'текст',
      gallery: [],
      video: { src: pendingSlot('pl'), type: 'hls', chunks: 2 }
    },
    media: [
      { field: 'video', slot: 'pl', dir: 'video-abc', name: 'playlist.m3u8', bytes: bytes('#EXTM3U') },
      ...segments.map((name) => ({
        field: 'video',
        dir: 'video-abc',
        name,
        bytes: bytes(name)
      }))
    ]
  });

  const record = gh.json('static/data/blog/s-hls.json');
  eq('плейлист получил URL подкаталога', record.video.src, '/media/video-abc/playlist.m3u8');
  ok('плейлист лежит в подкаталоге', gh.file('static/media/video-abc/playlist.m3u8') !== undefined);
  ok('сегмент 0 сохранил имя', gh.file('static/media/video-abc/seg00000.m4s') !== undefined);
  ok('init-сегмент на месте', gh.file('static/media/video-abc/init.mp4') !== undefined);
  eq('в JSON нет отдельных сегментов', Object.keys(record.video).sort(), ['chunks', 'src', 'type']);
}

{
  const gh = fakeGitHub();
  await throws(
    'незагруженный слот не даёт сохранить',
    () =>
      saveItem({
        client: gh.client,
        config,
        collection: 'blog',
        values: {
          title: 'Без файла',
          date: '2026-12-01',
          content: 'x',
          gallery: [{ src: pendingSlot('lost'), alt: '' }],
          video: emptyVideo()
        },
        media: []
      }),
    'Не удалось загрузить'
  );
}

{
  const gh = fakeGitHub();
  const progress = [];
  await saveItem({
    client: gh.client,
    config,
    collection: 'blog',
    values: {
      title: 'С прогрессом',
      date: '2026-12-01',
      content: 'x',
      gallery: ['/media/a.jpg'],
      video: emptyVideo()
    },
    media: [
      { field: 'gallery', name: 'a.jpg', bytes: bytes('1') },
      { field: 'gallery', name: 'b.jpg', bytes: bytes('2') },
      { field: 'gallery', name: 'c.jpg', bytes: bytes('3') }
    ],
    onProgress: (state) => progress.push(state)
  });

  ok('onProgress вызывался', progress.length > 0);
  eq('прогресс доходит до конца', progress.at(-1), {
    phase: 'upload',
    done: progress.at(-1).total,
    total: progress.at(-1).total
  });
  ok('файлов больше одного', progress.at(-1).total >= 4); // 3 картинки + JSON + index.json
  eq('старые записи галереи не потеряны', gh.json('static/data/blog/s-progressom.json').gallery.length, 4);
}

{
  const gh = fakeGitHub();
  await saveItem({
    client: gh.client,
    config,
    collection: 'blog',
    values: {
      title: 'Без галереи',
      date: '2026-12-01',
      content: 'x',
      gallery: [],
      video: emptyVideo()
    },
    media: []
  });
  const record = gh.json('static/data/blog/bez-galerei.json');
  eq('пустая галерея остаётся массивом', record.gallery, []);
  eq('пустое видео остаётся объектом', record.video, { src: '' });
  eq('обложка не выдумывается', record.cover, '');
}

/* ------------------------------------------------------------------ */
console.log(`\n${failed ? '✗' : '✓'} медиа: ${passed} проверок пройдено, ${failed} провалено`);
process.exit(failed ? 1 : 0);
