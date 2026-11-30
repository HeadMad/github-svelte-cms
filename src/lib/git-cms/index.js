export { GitHubClient, GitHubError, ROLE_LABELS, decodeBase64, encodeBase64, resolveRole } from './github.js';
export {
  getCollection,
  getCollectionSlugs,
  getItem,
  initLoader,
  pickIndexFields,
  publicUrl,
  readJson,
  withBase
} from './loader.js';
export { deleteItem, publishDraft, saveItem, saveSingle } from './actions.js';
export { canEdit, canPublish, createClient, readStoredToken, storeToken } from './state.svelte.js';
export { emptyValues, formatDate, slugify, validate } from './utils.js';

// Компоненты
export { default as GitCmsAdmin } from './components/GitCmsAdmin.svelte';
export { default as CollectionList } from './components/CollectionList.svelte';
export { default as FormBuilder } from './components/FormBuilder.svelte';
export { default as LoginScreen } from './components/LoginScreen.svelte';
export { default as MediaUploader } from './components/MediaUploader.svelte';

// Единый объект с методами чтения: cms.getItem / cms.getCollection / cms.initLoader
import { getCollection, getCollectionSlugs, getItem, initLoader } from './loader.js';
export const cms = { initLoader, getItem, getCollection, getCollectionSlugs };
