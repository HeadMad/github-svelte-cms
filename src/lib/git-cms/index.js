export { GitHubClient, GitHubError, ROLE_LABELS, decodeBase64, encodeBase64, resolveRole } from './github.js';
export {
  getCollection,
  getCollectionSlugs,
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
export { escapeHtml, markdownToText, renderMarkdown } from './markdown.js';
export { deleteItem, publishDraft, saveItem, saveSingle } from './actions.js';
export { canEdit, canPublish, createClient, readStoredToken, storeToken } from './state.svelte.js';
export { emptyValues, formatDate, slugify, validate } from './utils.js';

// Компоненты
export { default as GitCmsAdmin } from './components/GitCmsAdmin.svelte';
export { default as CollectionList } from './components/CollectionList.svelte';
export { default as FormBuilder } from './components/FormBuilder.svelte';
export { default as LoginScreen } from './components/LoginScreen.svelte';
export { default as MediaUploader } from './components/MediaUploader.svelte';

// Единый объект с методами чтения:
// cms.getItem / cms.getCollection / cms.getCollectionSlugs / cms.initLoader / cms.renderMarkdown
import { getCollection, getCollectionSlugs, getItem, initLoader } from './loader.js';
import { renderMarkdown } from './markdown.js';
export const cms = { initLoader, getItem, getCollection, getCollectionSlugs, renderMarkdown };
