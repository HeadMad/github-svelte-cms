/** state.svelte.js — сессия админки (токен хранится только в localStorage браузера). */

import { GitHubClient } from './github.js';
import { resolveRepo } from './loader.js';

const TOKEN_KEY = 'git-cms:token';

export function readStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function storeToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* приватный режим — работаем без запоминания */
  }
}

export function createClient(config, token) {
  const { owner, repo, branch } = resolveRepo(config);
  return new GitHubClient({ token, owner, repo, branch });
}

export const canEdit = (role) => role === 'admin' || role === 'editor' || role === 'author';
export const canPublish = (role) => role === 'admin' || role === 'editor';
