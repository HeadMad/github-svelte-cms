// Тесты записи через Git Data API с фейковым GitHub: атомарный коммит, повтор при конфликте 422,
// пересборка index.json от актуальной ветки, удаление, черновик для автора.
// Запуск: node test/commit.test.js
import { register } from 'node:module';

register('./hooks/app-paths-hook.mjs', import.meta.url);

const { GitHubClient, decodeBase64 } = await import('../src/lib/git-cms/github.js');
const { saveItem, deleteItem } = await import('../src/lib/git-cms/actions.js');

let failed = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`}`);
};

const INDEX = 'static/data/blog/index.json';
const R = '/repos/o/r';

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
      indexFields: ['title', 'date', 'slug'],
      fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'slug', type: 'text' },
        { name: 'date', type: 'date', required: true },
        { name: 'author', type: 'text', required: true },
        { name: 'content', type: 'markdown', required: true }
      ]
    }
  }
};

/**
 * Фейковый GitHub. Хранит ветки, деревья и блобы в памяти.
 * onFirstPatch — вызывается ОДИН раз перед первым отклонённым PATCH: имитирует
 * параллельного редактора, который успел закоммитить в main (ref стал не fast-forward).
 */
function fakeGitHub({ files, onConflictOnce = null }) {
  let seq = 0;
  const id = (p) => `${p}${++seq}`;
  const blobs = new Map(); // sha -> text
  const trees = new Map(); // tree sha -> { path: text }
  const commitTree = new Map(); // commit sha -> tree sha
  const heads = new Map(); // branch -> commit sha
  const log = { patches: [], pulls: 0 };

  const initial = id('c');
  commitTree.set(initial, id('t'));
  trees.set(commitTree.get(initial), { ...files });
  heads.set('main', initial);

  const json = (body, status = 200) =>
    new Response(body === undefined ? '' : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' }
    });

  const newCommitOn = (base, changes) => {
    const tree = { ...trees.get(commitTree.get(base)), ...changes };
    const t = id('t');
    trees.set(t, tree);
    const c = id('c');
    commitTree.set(c, t);
    return c;
  };

  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const p = decodeURIComponent(u.pathname);
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;

    // чтение актуального файла из main (для readIndex)
    if (method === 'GET' && p.startsWith(`${R}/contents/`)) {
      const path = p.slice(`${R}/contents/`.length);
      const tree = trees.get(commitTree.get(heads.get('main')));
      if (!(path in tree)) return json({ message: 'Not Found' }, 404);
      return json({
        content: Buffer.from(tree[path], 'utf8').toString('base64'),
        sha: 'x',
        path
      });
    }

    const ref = p.match(new RegExp(`^${R}/git/ref/heads/(.+)$`));
    if (method === 'GET' && ref) {
      const sha = heads.get(ref[1]);
      return sha ? json({ object: { sha } }) : json({ message: 'Not Found' }, 404);
    }

    const commitGet = p.match(new RegExp(`^${R}/git/commits/(.+)$`));
    if (method === 'GET' && commitGet) {
      return json({ sha: commitGet[1], tree: { sha: commitTree.get(commitGet[1]) } });
    }

    if (method === 'POST' && p === `${R}/git/blobs`) {
      const sha = id('b');
      blobs.set(sha, decodeBase64(body.content));
      return json({ sha }, 201);
    }

    if (method === 'POST' && p === `${R}/git/trees`) {
      const changes = {};
      for (const e of body.tree) changes[e.path] = e.sha === null ? undefined : blobs.get(e.sha);
      const merged = { ...trees.get(body.base_tree) };
      for (const [k, v] of Object.entries(changes)) {
        if (v === undefined) delete merged[k];
        else merged[k] = v;
      }
      const sha = id('t');
      trees.set(sha, merged);
      return json({ sha }, 201);
    }

    if (method === 'POST' && p === `${R}/git/commits`) {
      const sha = id('c');
      commitTree.set(sha, body.tree);
      return json({ sha }, 201);
    }

    if (method === 'POST' && p === `${R}/git/refs`) {
      const name = body.ref.replace('refs/heads/', '');
      heads.set(name, body.sha);
      return json({ ref: body.ref }, 201);
    }

    const patch = p.match(new RegExp(`^${R}/git/refs/heads/(.+)$`));
    if (method === 'PATCH' && patch) {
      const branch = patch[1];
      log.patches.push(branch);
      if (branch === 'main' && onConflictOnce) {
        const hook = onConflictOnce;
        onConflictOnce = null;
        hook({ heads, newCommitOn, setHead: (sha) => heads.set('main', sha) });
        return json({ message: 'Update is not a fast forward' }, 422);
      }
      heads.set(branch, body.sha);
      return json({ ref: `refs/heads/${branch}` });
    }

    if (method === 'POST' && p === `${R}/pulls`) {
      log.pulls++;
      return json({ html_url: 'https://github.com/o/r/pull/7', number: 7 }, 201);
    }

    return json({ message: `unhandled ${method} ${p}` }, 500);
  };

  const client = new GitHubClient({ token: 't', owner: 'o', repo: 'r', branch: 'main' });
  const headFiles = (branch = 'main') => trees.get(commitTree.get(heads.get(branch)));
  return { client, log, headFiles, heads };
}

const seedIndex = [{ title: 'A', date: '2024-01-01', slug: 'a' }];
const seedFiles = () => ({
  [INDEX]: JSON.stringify(seedIndex, null, 2) + '\n',
  'static/data/blog/a.json': JSON.stringify({ title: 'A', slug: 'a', date: '2024-01-01' }) + '\n'
});

const newValues = {
  title: 'Новая',
  slug: 'new',
  date: '2024-05-01',
  author: 'Яна',
  content: '# Привет\n\nТекст'
};

/* ---- 1. обычный коммит: одна попытка, index.json содержит старое и новое ---- */
{
  const gh = fakeGitHub({ files: seedFiles() });
  await saveItem({ client: gh.client, config, collection: 'blog', values: newValues, role: 'editor' });
  const index = JSON.parse(gh.headFiles()[INDEX]);
  eq('коммит без конфликта: одна попытка PATCH', gh.log.patches, ['main']);
  eq('коммит: index.json содержит обе записи', index.map((e) => e.slug).sort(), ['a', 'new']);
  truthy('коммит: файл записи создан', 'static/data/blog/new.json' in gh.headFiles());
}

/* ---- 2. конфликт 422: повтор ПЕРЕЧИТЫВАЕТ index.json и не теряет чужую запись ---- */
{
  const gh = fakeGitHub({
    files: seedFiles(),
    onConflictOnce: ({ heads, newCommitOn, setHead }) => {
      // параллельный редактор добавил запись "other" и обновил main
      const other = JSON.stringify(
        [
          { title: 'A', date: '2024-01-01', slug: 'a' },
          { title: 'Other', date: '2024-03-01', slug: 'other' }
        ],
        null,
        2
      ) + '\n';
      const c = newCommitOn(heads.get('main'), { [INDEX]: other });
      setHead(c);
    }
  });
  await saveItem({ client: gh.client, config, collection: 'blog', values: newValues, role: 'editor' });
  const index = JSON.parse(gh.headFiles()[INDEX]);
  eq('конфликт: два PATCH (422, затем успех)', gh.log.patches, ['main', 'main']);
  eq(
    'конфликт: чужая запись "other" НЕ потеряна при повторе',
    index.map((e) => e.slug).sort(),
    ['a', 'new', 'other']
  );
}

/* ---- 3. удаление с конфликтом: удаляется только своя запись, чужая остаётся ---- */
{
  const gh = fakeGitHub({
    files: seedFiles(),
    onConflictOnce: ({ heads, newCommitOn, setHead }) => {
      const other = JSON.stringify(
        [
          { title: 'A', date: '2024-01-01', slug: 'a' },
          { title: 'Other', date: '2024-03-01', slug: 'other' }
        ],
        null,
        2
      ) + '\n';
      setHead(newCommitOn(heads.get('main'), { [INDEX]: other }));
    }
  });
  await deleteItem({
    client: gh.client,
    config,
    collection: 'blog',
    item: { slug: 'a', title: 'A' },
    role: 'editor'
  });
  const files = gh.headFiles();
  const index = JSON.parse(files[INDEX]);
  eq('удаление с конфликтом: index без "a", с "other"', index.map((e) => e.slug), ['other']);
  eq('удаление: файл a.json удалён из дерева', 'static/data/blog/a.json' in files, false);
}

/* ---- 4. автор: черновик-ветка + PR, index собирается от main ---- */
{
  const gh = fakeGitHub({ files: seedFiles() });
  const res = await saveItem({
    client: gh.client,
    config,
    collection: 'blog',
    values: newValues,
    role: 'author'
  });
  const draftBranch = [...gh.heads.keys()].find((k) => k.startsWith('cms-draft/'));
  truthy('автор: создана ветка cms-draft/…', Boolean(draftBranch));
  truthy('автор: создан PR', gh.log.pulls === 1);
  eq('автор: ответ содержит draft=true', res.draft, true);
  const index = JSON.parse(gh.headFiles(draftBranch)[INDEX]);
  eq('автор: в черновике index содержит новую запись', index.map((e) => e.slug).sort(), ['a', 'new']);
  eq('автор: main не изменён', JSON.parse(gh.headFiles()[INDEX]).map((e) => e.slug), ['a']);
}

function truthy(name, v) {
  eq(name, Boolean(v), true);
}

console.log(failed === 0 ? '\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' : `\nПРОВАЛЕНО: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
