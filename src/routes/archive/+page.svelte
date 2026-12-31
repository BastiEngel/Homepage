<script lang="ts">
	import Nav from '$lib/components/Nav.svelte';
	import ArchiveStairs from '$lib/components/ArchiveStairs.svelte';
	import { newestFirst } from '$lib/archive/entries';
</script>

<Nav />

<main class="relative">
	<ArchiveStairs entries={newestFirst} />
</main>
