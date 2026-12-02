/**
 * cms.config.js — схема сайта для Git CMS.
 * Всё, что здесь описано, появляется в админке /admin автоматически.
 */
export default {
  github: {
    // owner и repo можно не указывать: на <owner>.github.io/<repo>/ они
    // определяются из адреса страницы, в GitHub Actions — из GITHUB_REPOSITORY.
    owner: 'HeadMad',
    repo: 'github-svelte-cms',
    branch: 'main',
    dataDir: 'static/data',      // JSON в репозитории
    mediaDir: 'static/media',    // картинки в репозитории
    publicMediaUrl: '/media',    // что записывается в JSON
    deployWorkflow: 'deploy.yml' // кнопка «Запустить деплой» (необязательно)
  },

  collections: {
    blog: {
      label: 'Статьи',
      icon: '📝',
      type: 'folder',
      indexFields: ['title', 'date', 'excerpt', 'cover', 'author', 'tags', 'featured'],
      fields: [
        { name: 'title', label: 'Заголовок', type: 'text', required: true, placeholder: 'О чём статья' },
        { name: 'slug', label: 'Slug (адрес)', type: 'text', placeholder: 'ostavte-pustym-dlya-avto' },
        { name: 'date', label: 'Дата', type: 'date', required: true },
        { name: 'author', label: 'Автор', type: 'text', required: true },
        { name: 'excerpt', label: 'Анонс', type: 'textarea', hint: '1–2 предложения для списка статей' },
        { name: 'cover', label: 'Обложка', type: 'image' },
        {
          name: 'gallery',
          label: 'Фотографии',
          type: 'gallery',
          max: 12,
          hint: 'Можно выбрать несколько файлов сразу. Первое фото автоматически станет обложкой, если обложка не задана.'
        },
        {
          name: 'video',
          label: 'Видео',
          type: 'video',
          hint: 'MP4/WebM до 24 МБ — играется нативно по Range. HLS-бандл — грузится сегментами и играет потоком. Ссылка — для больших файлов на CDN.'
        },
        { name: 'tags', label: 'Теги', type: 'tags' },
        { name: 'featured', label: 'Показывать на главной', type: 'boolean' },
        { name: 'content', label: 'Текст (Markdown)', type: 'markdown', required: true }
      ]
    },

    settings: {
      label: 'Настройки сайта',
      icon: '⚙️',
      type: 'single',
      fields: [
        { name: 'siteName', label: 'Название сайта', type: 'text', required: true },
        { name: 'siteDescription', label: 'Описание', type: 'textarea', required: true },
        { name: 'postsPerPage', label: 'Статей на страницу', type: 'number', min: 1, max: 50 },
        { name: 'maintenanceMode', label: 'Режим обслуживания', type: 'boolean' }
      ]
    }
  }
};
