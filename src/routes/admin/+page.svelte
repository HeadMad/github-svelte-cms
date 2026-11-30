<script>
  import { GitCmsAdmin } from '$lib/git-cms/index.js';
  import config from '../../../cms.config.js';
</script>

<svelte:head>
  <title>Админка</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<GitCmsAdmin {config} />
