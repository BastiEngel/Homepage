<script lang="ts">
	import Nav from '$lib/components/Nav.svelte';
	import ArchiveWarehouse from '$lib/components/ArchiveWarehouse.svelte';
	import { yearValue } from '$lib/archive/label';
	import { projects } from '$lib/content';

	const newestFirst = [...projects].sort((a, b) => yearValue(b) - yearValue(a));
</script>

<Nav />

<main class="relative">
	<ArchiveWarehouse projects={newestFirst} />
</main>
