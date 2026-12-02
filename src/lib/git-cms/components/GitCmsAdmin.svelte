<script>
  import { cleanupMedia, publishDraft, deleteItem, saveItem, saveSingle, scanMedia } from '../actions.js';
  import { ROLE_LABELS } from '../github.js';
  import { canEdit } from '../state.svelte.js';
  import { createClient, readStoredToken, storeToken } from '../state.svelte.js';
  import { untrack } from 'svelte';
  import { emptyValues, validate } from '../utils.js';
  import CollectionList from './CollectionList.svelte';
  import FormBuilder from './FormBuilder.svelte';
  import LoginScreen from './LoginScreen.svelte';

  let { config } = $props();

  const collectionNames = $derived(Object.keys(config.collections));

  let client = $state.raw(null);
  let session = $state(null);
  let booting = $state(true);
  let authError = $state('');

  let activeName = $state(untrack(() => Object.keys(config.collections)[0]));
  let mode = $state('list'); // list | edit
  let items = $state([]);
  let loadingList = $state(false);

  let values = $state({});
  let original = $state({});
  let media = $state({});          // простое поле image: один файл
  let mediaSets = $state({});      // gallery/video: [{ slot, file, dir }]
  let errors = $state({});
  let saving = $state(false);
  let progress = $state(null);     // { done, total } — загрузка блобов
  let toast = $state(null);

  let booted = false;

  const activeSchema = $derived(config.collections[activeName]);
  const role = $derived(session?.role ?? 'guest');
  const writable = $derived(canEdit(role));
  const isSingle = $derived(activeSchema?.type === 'single');
  const title = $derived(activeSchema?.label ?? '');

  const dataDir = $derived(config.github.dataDir);
  const itemPath = $derived((slug) => `${dataDir}/${activeName}/${slug}.json`);

  $effect(() => {
    if (booted) return;
    booted = true;
    boot();
  });

  function notify(text, { type = 'ok', prUrl = '' } = {}) {
    toast = { text, type, prUrl };
    setTimeout(() => (toast = null), 6000);
  }

  async function boot() {
    const token = readStoredToken();
    if (!token) {
      booting = false;
      return;
    }
    const candidate = createClient(config, token);
    try {
      const s = await candidate.getSession();
      client = candidate;
      session = s;
      await loadList();
    } catch (e) {
      authError = e?.message ?? 'Не удалось проверить сохранённый токен';
      storeToken('');
    } finally {
      booting = false;
    }
  }

  async function loadList() {
    if (!client) return;
    loadingList = true;
    try {
      if (isSingle) {
        const file = await client.getTextFile(`${dataDir}/${activeName}.json`).catch(() => null);
        items = file?.text ? [JSON.parse(file.text)] : [];
      } else {
        const file = await client.getTextFile(`${dataDir}/${activeName}/index.json`).catch(() => null);
        if (file?.text) {
          const parsed = JSON.parse(file.text);
          items = Array.isArray(parsed) ? parsed : [];
        } else {
          items = await listFromDirectory();
        }
      }
    } catch (e) {
      notify(e?.message ?? 'Не удалось загрузить список', { type: 'error' });
      items = [];
    } finally {
      loadingList = false;
    }
  }

  /** index.json нет — читаем файлы папки (медленнее, но работает). */
  async function listFromDirectory() {
    const entries = await client.listDir(`${dataDir}/${activeName}`).catch(() => []);
    const files = entries.filter((e) => e.type === 'file' && e.name.endsWith('.json') && e.name !== 'index.json');
    const out = [];
    for (const file of files) {
      const text = await client.getTextFile(file.path).catch(() => null);
      if (!text?.text) continue;
      try {
        const record = JSON.parse(text.text);
        out.push({ slug: record.slug ?? file.name.replace(/\.json$/, ''), title: record.title });
      } catch {
        /* пропускаем битый файл */
      }
    }
    return out;
  }

  function selectCollection(name) {
    if (name === activeName && mode === 'list') return;
    activeName = name;
    mode = 'list';
    loadList();
  }

  function openNew() {
    const schema = config.collections[activeName];
    if (schema.type === 'single') {
      openSingle();
      return;
    }
    values = emptyValues(schema);
    if ('date' in values) values.date = new Date().toISOString().slice(0, 10);
    original = {};
    media = {};
    mediaSets = {};
    errors = {};
    mode = 'edit';
  }

  async function openSingle() {
    const file = await client.getTextFile(`${dataDir}/${activeName}.json`).catch(() => null);
    const record = file?.text ? JSON.parse(file.text) : {};
    values = { ...emptyValues(config.collections[activeName]), ...record };
    original = record;
    media = {};
    mediaSets = {};
    errors = {};
    mode = 'edit';
  }

  async function openEdit(item) {
    if (isSingle) {
      await openSingle();
      return;
    }
    try {
      const file = await client.getTextFile(itemPath(item.slug));
      if (!file?.text) throw new Error('Файл не найден');
      const record = JSON.parse(file.text);
      values = { ...record };
      original = record;
      media = {};
      mediaSets = {};
      errors = {};
      mode = 'edit';
    } catch (e) {
      notify(e?.message ?? 'Не удалось открыть запись', { type: 'error' });
    }
  }

  function setMedia(field, file) {
    if (file) media[field] = file;
    else delete media[field];
  }

  /** Очередь файлов поля gallery/video: пришла из дочерних компонентов целиком. */
  function setMediaSet(field, list) {
    if (Array.isArray(list) && list.length) mediaSets[field] = list;
    else delete mediaSets[field];
  }

  async function collectMedia() {
    const out = [];
    for (const [field, file] of Object.entries(media)) {
      if (!file) continue;
      out.push({ field, name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    }
    for (const [field, list] of Object.entries(mediaSets)) {
      for (const item of list ?? []) {
        if (!item?.file) continue;
        out.push({
          field,
          name: item.file.name,
          bytes: new Uint8Array(await item.file.arrayBuffer()),
          slot: item.slot,
          dir: item.dir,
          meta: item.meta
        });
      }
    }
    return out;
  }

  async function save() {
    const schema = config.collections[activeName];
    const check = validate(schema, values);
    errors = check.errors;
    if (!check.ok) {
      notify('Заполните обязательные поля', { type: 'error' });
      return;
    }

    saving = true;
    progress = null;
    try {
      const pending = await collectMedia();
      const result =
        schema.type === 'single'
          ? await saveSingle({
              client,
              config,
              collection: activeName,
              values,
              original,
              media: pending,
              role,
              onProgress: (state) => (progress = state)
            })
          : await saveItem({
              client,
              config,
              collection: activeName,
              values,
              original,
              media: pending,
              role,
              onProgress: (state) => (progress = state)
            });

      notify(result.message, { prUrl: result.prUrl });
      mode = 'list';
      await loadList();
    } catch (e) {
      notify(e?.message ?? 'Не удалось сохранить', { type: 'error' });
    } finally {
      saving = false;
      progress = null;
    }
  }

  async function remove(item) {
    if (!confirm(`Удалить «${item.title ?? item.slug}»? Файл будет удалён из репозитория.`)) return;
    try {
      const result = await deleteItem({ client, config, collection: activeName, item, role });
      notify(result.message, { prUrl: result.prUrl });
      await loadList();
    } catch (e) {
      notify(e?.message ?? 'Не удалось удалить', { type: 'error' });
    }
  }

  /** Медиатека: показать неиспользуемые файлы и удалить их одним коммитом. */
  async function cleanOrphans() {
    try {
      notify('Сканируем медиатеку…');
      const { orphans } = await scanMedia({ client, config });
      if (!orphans.length) {
        notify('Неиспользуемых медиафайлов нет.');
        return;
      }
      const preview = orphans.slice(0, 8).map((f) => f.name).join('\n');
      const more = orphans.length > 8 ? `\n…и ещё ${orphans.length - 8}` : '';
      if (!confirm(`Удалить ${orphans.length} неиспользуемых файл(ов) из ${config.github.mediaDir}?\n\n${preview}${more}`)) return;

      const result = await cleanupMedia({ client, config, orphans, role });
      notify(result.message, { prUrl: result.prUrl });
    } catch (e) {
      notify(e?.message ?? 'Не удалось очистить медиатеку', { type: 'error' });
    }
  }

  async function publishNow() {
    try {
      await client.dispatchWorkflow(config.github.deployWorkflow, config.github.branch);
      notify('Деплой запущен. Сборка займёт 1–2 минуты.');
    } catch (e) {
      notify(e?.message ?? 'Не удалось запустить деплой', { type: 'error' });
    }
  }

  function logout() {
    storeToken('');
    client = null;
    session = null;
    items = [];
    mode = 'list';
  }

  function onLogin(event) {
    client = event.client;
    session = event.session;
    authError = '';
    loadList();
  }
</script>

{#if booting}
  <div class="gc-root gc-loading">Загружаем админку…</div>
{:else if !client || !session}
  <LoginScreen config={config} initialError={authError} onsuccess={onLogin} />
{:else}
  <div class="gc-root">
    <aside class="gc-sidebar">
      <div class="gc-brand">
        <strong>Git CMS</strong>
        <span class="gc-repo">{config.github.owner}/{config.github.repo}</span>
      </div>

      <nav class="gc-nav">
        {#each collectionNames as name}
          <button
            type="button"
            class="gc-nav-item"
            class:active={name === activeName}
            onclick={() => selectCollection(name)}
          >
            <span>{config.collections[name].icon ?? '•'}</span>
            {config.collections[name].label}
          </button>
        {/each}
      </nav>

      <div class="gc-who">
        <span class="gc-role">{ROLE_LABELS[role] ?? role}</span>
        {#if session.protected}<span class="gc-note">ветка защищена → правки через PR</span>{/if}
        <button class="gc-link" type="button" onclick={logout}>Выйти</button>
      </div>
    </aside>

    <main class="gc-main">
      <header class="gc-head">
        <div>
          <h1>{title}</h1>
          {#if role === 'viewer'}<p class="gc-note">Токен только для чтения — редактирование недоступно.</p>{/if}
        </div>
        <div class="gc-head-actions">
          {#if mode === 'edit'}
            <button class="gc-ghost" type="button" onclick={() => (mode = 'list')} disabled={saving}>← К списку</button>
            <button class="gc-primary" type="button" onclick={save} disabled={saving}>
              {saving ? (progress ? `Загружаем ${progress.done}/${progress.total}…` : 'Сохраняем…') : 'Сохранить'}
            </button>
          {:else}
            {#if config.github.mediaDir && (role === 'admin' || role === 'editor')}
              <button class="gc-ghost" type="button" onclick={cleanOrphans} title="Найти файлы, на которые нет ссылок в JSON">
                Очистить медиа
              </button>
            {/if}
            {#if config.github.deployWorkflow && (role === 'admin' || role === 'editor')}
              <button class="gc-ghost" type="button" onclick={publishNow}>Опубликовать сейчас</button>
            {/if}
          {/if}
        </div>
      </header>

      {#if toast}
        <div class="gc-toast" class:error={toast.type === 'error'} role="status">
          <span>{toast.text}</span>
          {#if toast.prUrl}
            <a href={toast.prUrl} target="_blank" rel="noreferrer">Открыть PR →</a>
          {/if}
          <button type="button" onclick={() => (toast = null)} aria-label="Закрыть">×</button>
        </div>
      {/if}

      {#if mode === 'list'}
        <CollectionList
          {items}
          schema={activeSchema}
          loading={loadingList}
          canWrite={writable}
          oncreate={() => openNew()}
          onedit={(item) => openEdit(item)}
          ondelete={(item) => remove(item)}
        />
      {:else}
        <section class="gc-form">
          {#if !isSingle && original.slug}
            <p class="gc-slug">Файл: <code>{original.slug}.json</code></p>
          {/if}
          <FormBuilder
            schema={activeSchema}
            bind:values
            {errors}
            {media}
            onmedia={setMedia}
            onslots={setMediaSet}
            disabled={saving || !writable}
          />

          <div class="gc-form-actions">
            <button class="gc-ghost" type="button" onclick={() => (mode = 'list')} disabled={saving}>
              Отмена
            </button>
            <button class="gc-primary" type="button" onclick={save} disabled={saving || !writable}>
              {saving ? 'Сохраняем…' : role === 'author' ? 'Отправить на проверку' : 'Сохранить'}
            </button>
          </div>
        </section>
      {/if}
    </main>
  </div>
{/if}

<style>
  .gc-root {
    --gc-bg: #f6f7f9;
    --gc-card: #fff;
    --gc-border: #e5e7eb;
    --gc-text: #111827;
    --gc-muted: #6b7280;
    --gc-accent: #2563eb;

    display: grid;
    grid-template-columns: 240px minmax(0, 1fr);
    min-height: 100vh;
    background: var(--gc-bg);
    color: var(--gc-text);
    font: 15px/1.55 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  }
  .gc-loading { display: grid; place-items: center; color: var(--gc-muted); }
  .gc-sidebar {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1.25rem 1rem;
    background: var(--gc-card);
    border-right: 1px solid var(--gc-border);
  }
  .gc-brand { display: flex; flex-direction: column; gap: 0.15rem; }
  .gc-brand strong { font-size: 1rem; }
  .gc-repo { font-size: 0.75rem; color: var(--gc-muted); font-family: ui-monospace, monospace; }
  .gc-nav { display: flex; flex-direction: column; gap: 0.25rem; flex: 1; }
  .gc-nav-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.6rem;
    border: 0;
    border-radius: 9px;
    background: none;
    font: inherit;
    font-size: 0.9rem;
    text-align: left;
    color: inherit;
    cursor: pointer;
  }
  .gc-nav-item:hover { background: #f3f4f6; }
  .gc-nav-item.active { background: #eef2ff; color: #3730a3; font-weight: 600; }
  .gc-who { display: flex; flex-direction: column; gap: 0.3rem; border-top: 1px solid var(--gc-border); padding-top: 0.75rem; }
  .gc-role { font-size: 0.8rem; font-weight: 600; }
  .gc-note { margin: 0; font-size: 0.75rem; color: var(--gc-muted); }
  .gc-link { border: 0; background: none; padding: 0; font: inherit; font-size: 0.8rem; color: var(--gc-accent); cursor: pointer; text-align: left; }
  .gc-main { padding: 1.5rem 2rem 3rem; max-width: 1100px; width: 100%; }
  .gc-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; margin-bottom: 1.25rem; }
  .gc-head h1 { margin: 0; font-size: 1.4rem; }
  .gc-head-actions { display: flex; gap: 0.5rem; }
  .gc-primary {
    padding: 0.5rem 0.95rem;
    border: 0;
    border-radius: 9px;
    background: #111827;
    color: #fff;
    font: inherit;
    font-size: 0.88rem;
    font-weight: 600;
    cursor: pointer;
  }
  .gc-primary:disabled { opacity: 0.6; cursor: progress; }
  .gc-ghost {
    padding: 0.5rem 0.9rem;
    border: 1px solid #d1d5db;
    background: #fff;
    border-radius: 9px;
    font: inherit;
    font-size: 0.88rem;
    cursor: pointer;
  }
  .gc-toast {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem 0.85rem;
    margin-bottom: 1rem;
    border-radius: 10px;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    color: #065f46;
    font-size: 0.88rem;
  }
  .gc-toast.error { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
  .gc-toast a { color: inherit; font-weight: 600; }
  .gc-toast button { margin-left: auto; border: 0; background: none; font-size: 1.1rem; cursor: pointer; color: inherit; line-height: 1; }
  .gc-form {
    background: var(--gc-card);
    border: 1px solid var(--gc-border);
    border-radius: 13px;
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .gc-slug { margin: 0; font-size: 0.8rem; color: var(--gc-muted); }
  .gc-slug code { background: #f3f4f6; padding: 0.1rem 0.3rem; border-radius: 5px; }
  .gc-form-actions { display: flex; justify-content: flex-end; gap: 0.5rem; border-top: 1px solid var(--gc-border); padding-top: 1rem; }

  @media (max-width: 760px) {
    .gc-root { grid-template-columns: 1fr; }
    .gc-sidebar { flex-direction: row; align-items: center; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--gc-border); }
    .gc-nav { flex-direction: row; }
    .gc-who { border: 0; padding: 0; }
    .gc-main { padding: 1rem; }
    .gc-head { flex-direction: column; }
  }
</style>
