<script lang="ts">
	import Nav from '$lib/components/Nav.svelte';
	import Hero from '$lib/components/Hero.svelte';
	import GarlandLine from '$lib/components/GarlandLine.svelte';
	import GarlandTag from '$lib/components/GarlandTag.svelte';
	import ProjectSection from '$lib/components/ProjectSection.svelte';

	import ContactForm from '$lib/components/ContactForm.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import { about, archive, projects } from '$lib/content';
	import type { GarlandPoint } from '$lib/types';

	const sections = [...projects, archive, about];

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

	<!-- Garland tags hanging from the line (desktop only) -->
	{#each sections as project, i}
		{#if garlandPoints[i]}
			<GarlandTag
				{project}
				point={garlandPoints[i]}
				index={i}
				viewportWidth={innerWidth}
				reverseGradient={i >= sections.length - 3}
			/>
		{/if}
	{/each}

	<Hero />


	<div class="mt-20">
		{#each sections as project, i}
			<ProjectSection {project} index={i} />
		{/each}
	</div>

	<ContactForm />
</main>

<Footer />
