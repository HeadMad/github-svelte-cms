<script>
  let { children } = $props();
</script>

<svelte:head>
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📝</text></svg>" />
</svelte:head>

{@render children()}

<style>
  :global(*) { box-sizing: border-box; }
  :global(body) {
    margin: 0;
    font: 16px/1.65 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    color: #111827;
    background: #fff;
  }
  :global(a) { color: #2563eb; }
</style>
