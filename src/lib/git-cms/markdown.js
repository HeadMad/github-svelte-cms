/**
 * markdown.js — рендер Markdown-контента из админки.
 *
 * Markdown умеет вставлять сырой HTML, поэтому любой `{@html ...}` без очистки —
 * это XSS: автор с ролью `author` (или украденный токен) может выполнить скрипт
 * в браузере администратора и забрать PAT из localStorage. Здесь HTML всегда
 * проходит через DOMPurify.
 *
 * isomorphic-dompurify даёт рабочий sanitizer и в браузере, и в Node при
 * пререндере: обычный dompurify в Node молча возвращает вход без очистки.
 */

import { marked } from 'marked';
import DOMPurify from 'isomorphic-dompurify';

const PURIFY_CONFIG = {
  ALLOWED_TAGS: [
    'a', 'abbr', 'b', 'blockquote', 'br', 'code', 'del', 'details', 'div', 'em', 'figcaption',
    'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'mark',
    'ol', 'p', 'pre', 'q', 's', 'small', 'span', 'strong', 'sub', 'summary', 'sup', 'table',
    'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul'
  ],
  ALLOWED_ATTR: ['href', 'title', 'alt', 'src', 'srcset', 'width', 'height', 'class', 'id', 'colspan', 'rowspan', 'start'],
  // только http(s), mailto, tel и относительные ссылки — javascript: и data: отсекаются
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'button'],
  FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick', 'onmouseover', 'formaction']
};

marked.setOptions({ gfm: true, breaks: true });

/**
 * Markdown → безопасный HTML.
 * @param {string} markdown
 * @param {{ sanitize?: boolean }} [opts] sanitize: false — только для доверенного контента
 * @returns {string}
 */
export function renderMarkdown(markdown, { sanitize = true } = {}) {
  const source = String(markdown ?? '');
  if (!source.trim()) return '';
  let html;
  try {
    html = marked.parse(source, { async: false });
  } catch {
    return `<pre>${escapeHtml(source)}</pre>`;
  }
  return sanitize ? DOMPurify.sanitize(html, PURIFY_CONFIG) : html;
}

/** Текст без разметки — для <title>, meta description и превью в списках. */
export function markdownToText(markdown, limit = 0) {
  const text = String(markdown ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!limit || text.length <= limit) return text;
  return `${text.slice(0, limit).replace(/[\s,.!?;:]+\S*$/, '')}…`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
