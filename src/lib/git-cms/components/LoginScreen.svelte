<script>
  import { ROLE_LABELS } from '../github.js';
  import { createClient, readStoredToken, storeToken } from '../state.svelte.js';
  import { untrack } from 'svelte';

  let { config, onsuccess, initialError = '' } = $props();

  let token = $state(readStoredToken());
  let busy = $state(false);
  // untrack: initialError — только стартовое значение, дальше состоянием управляет error
  let error = $state(untrack(() => initialError));
  let reveal = $state(false);

  async function submit(event) {
    event.preventDefault();
    const value = token.trim();
    if (!value) {
      error = 'Вставьте токен GitHub';
      return;
    }
    busy = true;
    error = '';
    try {
      const client = createClient(config, value);
      const session = await client.getSession();
      if (session.role === 'none') {
        throw new Error('У токена нет доступа к этому репозиторию. Проверьте права Contents и Pull requests.');
      }
      storeToken(value);
      onsuccess?.({ client, session });
    } catch (e) {
      error = e?.message ?? 'Не удалось проверить токен';
    } finally {
      busy = false;
    }
  }
</script>

<div class="gc-login">
  <form class="gc-card" onsubmit={submit}>
    <h1>Вход в админку</h1>
    <p class="gc-muted">
      Репозиторий <code>{config.github.owner}/{config.github.repo}</code>, ветка
      <code>{config.github.branch}</code>.
    </p>

    <label class="gc-label" for="gc-token">Fine-grained токен GitHub</label>
    <div class="gc-token-row">
      <input
        id="gc-token"
        class="gc-input"
        type={reveal ? 'text' : 'password'}
        bind:value={token}
        placeholder="github_pat_…"
        autocomplete="off"
        spellcheck="false"
        disabled={busy}
      />
      <button type="button" class="gc-ghost" onclick={() => (reveal = !reveal)} disabled={busy}>
        {reveal ? 'Скрыть' : 'Показать'}
      </button>
    </div>

    {#if error}
      <p class="gc-error" role="alert">{error}</p>
    {/if}

    <button class="gc-primary" type="submit" disabled={busy}>
      {busy ? 'Проверяем…' : 'Войти'}
    </button>

    <details class="gc-help">
      <summary>Где взять токен</summary>
      <ol>
        <li>GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens.</li>
        <li>Repository access: <b>Only select repositories</b> → {config.github.owner}/{config.github.repo}.</li>
        <li>
          Permissions: <b>Contents</b> и <b>Pull requests</b> — Read and write; <b>Actions</b> — Read and write
          (для кнопки деплоя); <b>Metadata</b> — Read-only (само собой).
        </li>
        <li>Скопируйте токен: он показывается один раз.</li>
      </ol>
      <p class="gc-muted">
        Токен сохраняется только в этом браузере (localStorage) и не отправляется никуда, кроме api.github.com.
      </p>
    </details>

    <p class="gc-muted gc-small">
      Роли: {Object.entries(ROLE_LABELS)
        .filter(([key]) => key !== 'guest' && key !== 'none')
        .map(([, label]) => label)
        .join(' · ')}
    </p>
  </form>
</div>

<style>
  .gc-login {
    display: grid;
    place-items: center;
    min-height: 100vh;
    padding: 1.5rem;
    background: #f6f7f9;
    color: #111827;
    font: 15px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  }
  .gc-card {
    width: min(560px, 100%);
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 14px;
    padding: 1.75rem;
    box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  h1 { margin: 0 0 0.25rem; font-size: 1.35rem; }
  .gc-muted { color: #6b7280; margin: 0; }
  .gc-small { font-size: 0.8rem; }
  .gc-label { font-weight: 600; font-size: 0.85rem; margin-top: 0.5rem; }
  .gc-token-row { display: flex; gap: 0.5rem; }
  .gc-input {
    flex: 1;
    padding: 0.6rem 0.7rem;
    border: 1px solid #d1d5db;
    border-radius: 9px;
    font: inherit;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.85rem;
  }
  .gc-input:focus { outline: 2px solid #2563eb33; border-color: #2563eb; }
  .gc-primary {
    margin-top: 0.5rem;
    padding: 0.65rem 1rem;
    border: 0;
    border-radius: 9px;
    background: #111827;
    color: #fff;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .gc-primary:disabled { opacity: 0.6; cursor: progress; }
  .gc-ghost {
    padding: 0 0.8rem;
    border: 1px solid #d1d5db;
    background: #fff;
    border-radius: 9px;
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }
  .gc-error {
    margin: 0;
    padding: 0.6rem 0.75rem;
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #991b1b;
    border-radius: 9px;
    font-size: 0.88rem;
  }
  .gc-help { font-size: 0.88rem; color: #374151; }
  .gc-help summary { cursor: pointer; color: #2563eb; }
  .gc-help ol { margin: 0.5rem 0; padding-left: 1.2rem; }
  code {
    background: #f3f4f6;
    padding: 0.1rem 0.3rem;
    border-radius: 5px;
    font-size: 0.85em;
  }
</style>
