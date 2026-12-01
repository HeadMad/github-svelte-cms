<script>
  import { page } from '$app/state';
  import { base } from '$app/paths';

  const status = $derived(page.status ?? 404);
  const message = $derived(page.error?.message ?? 'Страница не найдена');
</script>

<svelte:head>
  <title>{status} — страница не найдена</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="wrap">
  <p class="code">{status}</p>
  <h1>{message}</h1>
  <p class="hint">
    Возможно, адрес устарел или в нём опечатка. Все материалы доступны из
    <a href="{base}/blog/">списка статей</a>.
  </p>
  <a class="home" href="{base}/">На главную</a>
</div>

<style>
  .wrap {
    max-width: 34rem;
    margin: 12vh auto;
    padding: 0 1.25rem;
    text-align: center;
  }
  .code {
    margin: 0;
    font-size: 4rem;
    font-weight: 800;
    line-height: 1;
    color: #c7d2fe;
  }
  h1 {
    margin: 0.5rem 0 0.75rem;
    font-size: 1.5rem;
    color: #111827;
  }
  .hint {
    margin: 0 0 1.5rem;
    color: #4b5563;
  }
  .home {
    display: inline-block;
    padding: 0.6rem 1.2rem;
    border-radius: 0.6rem;
    background: #2563eb;
    color: #fff;
    text-decoration: none;
    font-weight: 600;
  }
  .home:hover {
    background: #1d4ed8;
  }
</style>
