/**
 * github-svelte-cms — точка входа пакета.
 *
 *   import { GitCmsAdmin, cms, withBase, renderMarkdown } from 'github-svelte-cms';
 *
 * cms.initLoader(config) вызывается один раз в src/routes/+layout.js.
 * Стили живут внутри .svelte-компонентов (scoped) — отдельный CSS-файл не нужен.
 */

/* --- GitHub REST ---------------------------------------------------- */
export { GitHubClient, GitHubError, ROLE_LABELS, decodeBase64, encodeBase64, resolveRole } from './github.js';

/* --- чтение контента ------------------------------------------------ */
export {
  getCollection,
  getCollectionSlugs,
  getConfig,
  getItem,
  initLoader,
  pickIndexFields,
  publicUrl,
  rawUrl,
  readJson,
  repoDataDir,
  resolveRepo,
  withBase
} from './loader.js';

/* --- медиа ---------------------------------------------------------- */
export {
  PENDING_PREFIX,
  VIDEO_CHUNK_BYTES,
  VIDEO_SINGLE_LIMIT,
  chunkName,
  findUnresolvedPending,
  formatBytes,
  isPending,
  parsePlaylist,
  pendingId,
  pendingSlot,
  planChunks,
  prepareImage,
  readVideoMeta,
  resolvePending,
  segmentName,
  videoKind
} from './media.js';

/* --- markdown ------------------------------------------------------- */
export { escapeHtml, markdownToText, renderMarkdown } from './markdown.js';

/* --- запись контента ------------------------------------------------ */
export { cleanupMedia, deleteItem, publishDraft, saveItem, saveSingle, scanMedia } from './actions.js';

/* --- сессия --------------------------------------------------------- */
export { canEdit, canPublish, createClient, readStoredToken, storeToken } from './state.svelte.js';

/* --- утилиты -------------------------------------------------------- */
export {
  emptyValues,
  emptyVideo,
  findOrphanedMedia,
  formatDate,
  isMediaEmpty,
  normalizeGallery,
  normalizeRecord,
  normalizeVideo,
  safeFileName,
  slugify,
  sortByDateDesc,
  validate
} from './utils.js';

/* --- компоненты ----------------------------------------------------- */
export { default as GitCmsAdmin } from './components/GitCmsAdmin.svelte';
export { default as CollectionList } from './components/CollectionList.svelte';
export { default as FormBuilder } from './components/FormBuilder.svelte';
export { default as LoginScreen } from './components/LoginScreen.svelte';
export { default as MediaUploader } from './components/MediaUploader.svelte';
export { default as GalleryUploader } from './components/GalleryUploader.svelte';
export { default as VideoField } from './components/VideoField.svelte';

/* --- компоненты для сайта (не для админки) -------------------------- */
export { default as MediaGallery } from './components/MediaGallery.svelte';
export { default as VideoPlayer } from './components/VideoPlayer.svelte';

import { cleanupMedia, deleteItem, publishDraft, saveItem, saveSingle, scanMedia } from './actions.js';
import { getCollection, getCollectionSlugs, getItem, initLoader, resolveRepo } from './loader.js';
import { markdownToText, renderMarkdown } from './markdown.js';
import { createClient, readStoredToken, storeToken } from './state.svelte.js';

/**
 * Короткий псевдоним для markdown → безопасный HTML.
 * Возвращаемое значение помещается в {@html ...}: строка уже очищена DOMPurify.
 */
export const html = renderMarkdown;

/**
 * Единый объект для страниц:
 *   cms.getItem / cms.getCollection / cms.getCollectionSlugs /
 *   cms.initLoader / cms.renderMarkdown / cms.markdownToText /
 *   cms.saveItem / cms.deleteItem / cms.scanMedia / cms.cleanupMedia /
 *   cms.createClient / cms.readStoredToken / cms.storeToken / cms.resolveRepo
 */
export const cms = {
  initLoader,
  resolveRepo,
  getItem,
  getCollection,
  getCollectionSlugs,
  renderMarkdown,
  markdownToText,
  saveItem,
  saveSingle,
  deleteItem,
  publishDraft,
  scanMedia,
  cleanupMedia,
  createClient,
  readStoredToken,
  storeToken
};
