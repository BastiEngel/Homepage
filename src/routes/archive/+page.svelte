<script lang="ts">
	import Nav from '$lib/components/Nav.svelte';
	import ArchiveStairs from '$lib/components/ArchiveStairs.svelte';
	import { yearValue } from '$lib/archive/label';
	import { boxes, projects } from '$lib/content';

	// Reversed instead of sorted downwards, so that the numbers of the boxes stay the same
	const newestFirst = [...projects, ...boxes]
		.sort((a, b) => yearValue(a) - yearValue(b))
		.reverse()
		.map((project) => ({ project, page: projects.find(({ id }) => id === project.id) }));
</script>

<Nav />

<main class="relative">
	<ArchiveStairs entries={newestFirst} />
</main>
