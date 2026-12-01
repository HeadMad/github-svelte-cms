<script>
  import { GitCmsAdmin } from 'github-svelte-cms';
  import config from '$lib/cms-config.js';
</script>

<svelte:head>
  <title>Админка</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<GitCmsAdmin {config} />
