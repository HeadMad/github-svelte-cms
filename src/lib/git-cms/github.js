/**
 * github.js — тонкий клиент GitHub REST API для CMS.
 *
 * Всё, что нужно CMS: проверить токен и права, прочитать файл, записать
 * несколько файлов ОДНИМ коммитом, создать черновик в ветке + PR, слить PR.
 * Никаких зависимостей, кроме fetch.
 */

const API = 'https://api.github.com';

export class GitHubError extends Error {
  constructor(message, status = 0, details = null) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.details = details;
  }
}

/* ------------------------------------------------------------------ */
/* base64 <-> UTF-8                                                    */
/* ------------------------------------------------------------------ */

/** В btoa нельзя передать Unicode — кодируем через TextEncoder. */
export function encodeBase64(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function decodeBase64(b64) {
  const binary = atob(String(b64).replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/* ------------------------------------------------------------------ */
/* Клиент                                                              */
/* ------------------------------------------------------------------ */

export class GitHubClient {
  constructor({ token, owner, repo, branch = 'main' }) {
    this.token = token;
    this.owner = owner;
    this.repo = repo;
    this.branch = branch;
    this.repoPath = `/repos/${owner}/${repo}`;
  }

  async request(path, { method = 'GET', body, allow404 = false, raw = false } = {}) {
    const headers = {
      Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let res;
    try {
      res = await fetch(API + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (e) {
      throw new GitHubError('Нет связи с api.github.com. Проверьте интернет.', 0, e);
    }

    if (res.status === 404 && allow404) return null;
    if (res.status === 204) return null;

    if (!res.ok) {
      let data = null;
      try {
        data = await res.json();
      } catch {
        /* пустое тело */
      }
      throw new GitHubError(messageFor(res.status, data), res.status, data);
    }

    if (raw) return res.text();
    if (res.headers.get('content-type')?.includes('json')) return res.json();
    return null;
  }

  /* ------------------------- сессия и права ------------------------ */

  /** Репозиторий + вычисленная роль. */
  async getSession() {
    const repo = await this.request(this.repoPath);
    const permissions = repo.permissions ?? {};
    const isProtected = await this.isBranchProtected();
    return {
      repo: {
        fullName: repo.full_name,
        defaultBranch: repo.default_branch,
        private: repo.private,
        htmlUrl: repo.html_url
      },
      permissions,
      protected: isProtected,
      role: resolveRole(permissions, isProtected)
    };
  }

  async isBranchProtected() {
    const data = await this.request(`${this.repoPath}/branches/${this.branch}/protection`, {
      allow404: true
    }).catch((e) => {
      if (e.status === 403) return null; // нет прав администратора — считаем неузнанным
      throw e;
    });
    return data !== null;
  }

  /* ----------------------------- чтение ---------------------------- */

  /** { text, sha } или null. */
  async getTextFile(path) {
    const encoded = encodePath(path);
    const meta = await this.request(
      `${this.repoPath}/contents/${encoded}?ref=${this.branch}`,
      { allow404: true }
    );
    if (!meta) return null;
    if (Array.isArray(meta)) return null; // это папка
    return { text: decodeBase64(meta.content ?? ''), sha: meta.sha, path: meta.path };
  }

  async listDir(path) {
    const data = await this.request(
      `${this.repoPath}/contents/${encodePath(path)}?ref=${this.branch}`,
      { allow404: true }
    );
    return Array.isArray(data) ? data : [];
  }

  /* ----------------------------- запись ---------------------------- */

  /**
   * Записать несколько файлов одним коммитом.
   * files: [{ path, content: string | Uint8Array | null }]  (null = удалить)
   * Промежуточных состояний нет: если упадёт любой шаг, ветка не изменится.
   *
   * Стоит 1 + N(blobs) + 3 REST-запроса: сохранение статьи с 0–2 картинками
   * укладывается в 6–8 вызовов при лимите 5000/час.
   * Принимает массив файлов ИЛИ функцию-builder `() => files | Promise<files>`.
   * Builder нужен, когда содержимое зависит от текущего состояния ветки (например,
   * index.json): при конфликте ref (ветку успел обновить кто-то другой) делается
   * один повтор, и builder вызывается заново — файлы пересобираются от актуального head,
   * а не переиспользуются устаревшие значения (иначе чужие записи в index.json были бы потеряны).
   */
  async commitFiles(filesOrBuilder, message, targetBranch = this.branch, options = {}) {
    for (let attempt = 0; ; attempt++) {
      const files =
        typeof filesOrBuilder === 'function' ? await filesOrBuilder() : filesOrBuilder;
      try {
        return await this.#commitFilesOnce(files, message, targetBranch, options);
      } catch (e) {
        if (attempt === 0 && (e.status === 409 || e.status === 422)) continue;
        throw e;
      }
    }
  }

  async #commitFilesOnce(files, message, targetBranch, { onProgress, concurrency = 4 } = {}) {
    const headSha = await this.getHeadSha(targetBranch);
    const head = await this.request(`${this.repoPath}/git/commits/${headSha}`);
    const baseTree = head.tree.sha;

    const tree = await this.#buildTree(files, onProgress, concurrency);

    const newTree = await this.request(`${this.repoPath}/git/trees`, {
      method: 'POST',
      body: { base_tree: baseTree, tree }
    });

    const commit = await this.request(`${this.repoPath}/git/commits`, {
      method: 'POST',
      body: { message, tree: newTree.sha, parents: [headSha] }
    });

    await this.request(`${this.repoPath}/git/refs/heads/${targetBranch}`, {
      method: 'PATCH',
      body: { sha: commit.sha, force: false }
    });

    return commit;
  }

  /**
   * Загрузить блобы и собрать элементы дерева.
   *
   * Блобы уходят параллельно (по умолчанию 4 одновременно): коммит с 60 сегментами
   * видео не должен занимать минуту, но и в лимит 5000 запросов/час не хочется влететь.
   * onProgress зовётся после каждого файла — на этом строится полоса загрузки в админке.
   */
  async #buildTree(files, onProgress, concurrency) {
    const tree = new Array(files.length);
    const queue = [];

    files.forEach((file, index) => {
      if (file.content === null) {
        tree[index] = { path: file.path, mode: '100644', type: 'blob', sha: null };
      } else {
        queue.push({ file, index });
      }
    });

    const total = queue.length;
    let done = 0;
    if (total) onProgress?.({ phase: 'upload', done: 0, total });

    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const blob = await this.request(`${this.repoPath}/git/blobs`, {
          method: 'POST',
          body: { content: encodeBase64(next.file.content), encoding: 'base64' }
        });
        tree[next.index] = { path: next.file.path, mode: '100644', type: 'blob', sha: blob.sha };
        done += 1;
        onProgress?.({ phase: 'upload', done, total });
      }
    };

    const lanes = Math.max(1, Math.min(concurrency, total || 1));
    await Promise.all(Array.from({ length: lanes }, worker));

    return tree;
  }

  async getHeadSha(branch = this.branch) {
    const ref = await this.request(`${this.repoPath}/git/ref/heads/${branch}`, { allow404: true });
    if (ref) return ref.object.sha;
    // Ветки ещё нет (пустой репозиторий) — падать нечем, пусть вызывающий обработает
    throw new GitHubError(`Ветка «${branch}» не найдена в репозитории`, 404, null);
  }

  /* --------------------------- черновики --------------------------- */

  /**
   * Ветка + коммит + PR. Возвращает { branch, prUrl, prNumber }.
   * Используется, когда ветка защищена: автор не публикует напрямую.
   */
  async createDraft({ files, message, title, body = '', base = this.branch }) {
    const headSha = await this.getHeadSha(base);
    const branch = `cms-draft/${slugifyBranch(message)}-${Date.now().toString(36)}`;

    await this.request(`${this.repoPath}/git/refs`, {
      method: 'POST',
      body: { ref: `refs/heads/${branch}`, sha: headSha }
    });

    await this.commitFiles(files, message, branch);

    const pr = await this.request(`${this.repoPath}/pulls`, {
      method: 'POST',
      body: { title: title || message, head: branch, base, body }
    });

    return { branch, prUrl: pr.html_url, prNumber: pr.number };
  }

  async mergePullRequest(number, method = 'squash') {
    await this.request(`${this.repoPath}/pulls/${number}/merge`, {
      method: 'PUT',
      body: { merge_method: method }
    });
  }

  async closePullRequest(number) {
    await this.request(`${this.repoPath}/pulls/${number}`, {
      method: 'PATCH',
      body: { state: 'closed' }
    });
  }

  /* --------------------------- прочее ------------------------------ */

  /** Запустить workflow (кнопка «Опубликовать сейчас»). */
  async dispatchWorkflow(file, ref = this.branch) {
    await this.request(`${this.repoPath}/actions/workflows/${encodeURIComponent(file)}/dispatches`, {
      method: 'POST',
      body: { ref }
    });
  }

  async getTraffic() {
    return this.request(`${this.repoPath}/traffic/views`);
  }
}

/* ------------------------------------------------------------------ */
/* вспомогательное                                                     */
/* ------------------------------------------------------------------ */

export function resolveRole(permissions, isProtected) {
  if (!permissions || (!permissions.pull && !permissions.push && !permissions.admin)) return 'none';
  if (permissions.admin) return 'admin';
  if (permissions.push) return isProtected ? 'author' : 'editor';
  if (permissions.pull) return 'viewer';
  return 'none';
}

export const ROLE_LABELS = {
  admin: 'Администратор',
  editor: 'Редактор',
  author: 'Автор (черновики)',
  viewer: 'Только чтение',
  none: 'Нет доступа',
  guest: 'Не выполнен вход'
};

const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');

const slugifyBranch = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30) || 'draft';

function messageFor(status, data) {
  const detail = data?.message ?? '';
  switch (status) {
    case 401:
      return 'Токен не принят GitHub (401). Проверьте, что скопировали его целиком и он не истёк.';
    case 403:
      return `GitHub отклонил запрос (403): ${detail || 'не хватает прав у токена'}.`;
    case 404:
      return `Не найдено (404): ${detail || 'проверьте owner/repo и права токена на этот репозиторий'}.`;
    case 409:
      return 'Конфликт: файл изменился, пока вы его редактировали. Обновите страницу.';
    case 422:
      return `Не удалось сохранить (422): ${detail || 'возможно, ветка успела измениться — обновите страницу'}.`;
    default:
      return `Ошибка GitHub API ${status}: ${detail || 'без описания'}`;
  }
}
