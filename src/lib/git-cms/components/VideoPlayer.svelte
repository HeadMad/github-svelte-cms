<script>
  /**
   * VideoPlayer — воспроизведение видео из записи CMS.
   *
   * Два режима, и они не равнозначны:
   *
   * 1. mp4 / webm — нативный <video preload="metadata">.
   *    Браузер запрашивает файл Range-запросами (`Range: bytes=0-`), поэтому
   *    видео начинает играть, не дожидаясь полной загрузки, а при перемотке
   *    докачивает нужный участок. Никакой ручной «нарезки на куски» не нужно:
   *    это уже делает HTTP, причём оптимальнее.
   *
   * 2. HLS (.m3u8) — сегментированный поток. Плеер получает плейлист,
   *    играет первые сегменты, пока грузятся следующие, и при перемотке
   *    тянет только нужный кусок. Safari играет нативно, Chrome/Firefox —
   *    через hls.js, если он подключён на странице (window.Hls).
   *
   * Компонент не тащит зависимостей в бандл: hls.js подгружается лениво,
   * только когда реально нужен HLS и браузер не умеет его сам (не Safari).
   * Если на странице уже есть window.Hls — используется он.
   */
  import { withBase } from '../loader.js';
  import { videoKind } from '../media.js';

  /** Версия-диапазон: jsDelivr отдаёт последний 1.x. Можно переопределить через prop hlsSrc. */
  const HLS_JS_URL = 'https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js';

  let {
    video,
    poster = '',
    title = '',
    caption = '',
    preload = 'metadata',
    loop = false,
    muted = false,
    hlsSrc = HLS_JS_URL,
    class: className = ''
  } = $props();

  let hlsLoader = null;

  /** Один раз на страницу: вставляем <script> и ждём window.Hls. */
  function loadHlsJs(url) {
    if (typeof window === 'undefined') return Promise.resolve(null);
    if (window.Hls) return Promise.resolve(window.Hls);
    if (!hlsLoader) {
      hlsLoader = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = url;
        script.async = true;
        script.onload = () => resolve(window.Hls ?? null);
        script.onerror = () => {
          hlsLoader = null;
          script.remove();
          reject(new Error('hls.js: не удалось загрузить ' + url));
        };
        document.head.appendChild(script);
      });
    }
    return hlsLoader;
  }

  const info = $derived(
    typeof video === 'string' ? { src: video } : video && typeof video === 'object' ? video : { src: '' }
  );
  const rawSrc = $derived(String(info.src ?? ''));
  const src = $derived(rawSrc ? withBase(rawSrc) : '');
  const kind = $derived(videoKind(rawSrc));
  const posterSrc = $derived(info.poster ? withBase(info.poster) : poster ? withBase(poster) : '');

  let el = $state(null);
  let hls = $state(null);
  let problem = $state('');

  $effect(() => {
    const url = src;
    const mode = kind;
    const node = el;
    if (!node || !url) return;

    let destroyed = false;

    const detach = () => {
      hls?.destroy?.();
      hls = null;
    };

    (async () => {
      detach();
      problem = '';
      node.removeAttribute('src');
      node.load?.();

      if (mode !== 'hls') {
        node.src = url;
        return;
      }

      // Нативный HLS — только там, где браузер уверенно его знает (Safari).
      // Chrome/Firefox отвечают «maybe» или пустой строкой — для них берём hls.js.
      if (node.canPlayType('application/vnd.apple.mpegurl') === 'probably') {
        node.src = url;
        return;
      }

      let Hls = null;
      try {
        Hls = await loadHlsJs(hlsSrc);
      } catch {
        Hls = null;
      }
      if (destroyed) return;

      if (Hls?.isSupported?.()) {
        const instance = new Hls({ maxBufferLength: 20, maxMaxBufferLength: 60, enableWorker: true });
        instance.loadSource(url);
        instance.attachMedia(node);
        hls = instance;
        return;
      }

      // hls.js не загрузился и браузер не умеет HLS — честно предупреждаем.
      node.src = url;
      problem =
        'Этот браузер не воспроизводит HLS без hls.js, а загрузить его не удалось. Выберите формат MP4 или проверьте сеть.';
    })();

    return () => {
      destroyed = true;
      detach();
    };
  });
</script>

{#if rawSrc}
  <figure class="vp {className}">
    <div class="vp-frame" style:aspect-ratio={info.width && info.height ? `${info.width} / ${info.height}` : null}>
      <video
        bind:this={el}
        poster={posterSrc || undefined}
        controls
        {preload}
        {loop}
        {muted}
        playsinline
        aria-label={title || info.title || 'Видео'}
        onerror={() => (problem = problem || 'Не удалось воспроизвести видео — проверьте формат и кодек.')}
      ></video>
    </div>

    {#if title || caption}
      <figcaption class="vp-caption">
        {#if title}<strong>{title}</strong>{/if}
        {#if caption}<span>{caption}</span>{/if}
      </figcaption>
    {/if}

    {#if problem}<p class="vp-problem">{problem}</p>{/if}
  </figure>
{/if}

<style>
  .vp { margin: 1.5rem 0; }
  .vp-frame {
    border-radius: 12px;
    overflow: hidden;
    background: #0f172a;
  }
  .vp-frame video {
    display: block;
    width: 100%;
    height: 100%;
    max-height: 70vh;
    background: #0f172a;
  }
  .vp-caption {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: baseline;
    margin-top: 0.5rem;
    font-size: 0.85rem;
    color: #4b5563;
  }
  .vp-caption strong { font-weight: 600; color: #111827; }
  .vp-problem {
    margin: 0.5rem 0 0;
    font-size: 0.82rem;
    color: #b45309;
    background: #fffbeb;
    border: 1px solid #fde68a;
    border-radius: 8px;
    padding: 0.5rem 0.7rem;
  }
</style>
