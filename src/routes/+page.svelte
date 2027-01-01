<script lang="ts">
	import Nav from '$lib/components/Nav.svelte';
	import Hero from '$lib/components/Hero.svelte';
	import GarlandLine from '$lib/components/GarlandLine.svelte';
	import GarlandKeytags from '$lib/components/GarlandKeytags.svelte';
	import ProjectSection from '$lib/components/ProjectSection.svelte';

	import ContactForm from '$lib/components/ContactForm.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import { about, archive, featured } from '$lib/content';
	import type { GarlandPoint } from '$lib/types';

	const sections = [...featured, archive, about];

	let garlandPoints = $state<GarlandPoint[]>([]);
	let innerWidth = $state(1440);

	function handleGarlandPoints(points: GarlandPoint[]) {
		garlandPoints = points;
	}
</script>

<svelte:window bind:innerWidth={innerWidth} />

<Nav />

<!-- Clipped sideways: the transparent edges of the tag images are wider than a phone -->
<main class="relative overflow-x-clip">
	<!-- Garland SVG line spanning the full page -->
	<GarlandLine
		onpoints={handleGarlandPoints}
		featuredCount={sections.length}
	/>

	<!-- Garland tags hanging from the line -->
	<GarlandKeytags {sections} points={garlandPoints} viewportWidth={innerWidth} />

	<Hero />


	<div class="mt-20">
		{#each sections as project, i}
			<ProjectSection {project} index={i} />
		{/each}
	</div>

	<ContactForm />
</main>

<Footer />
