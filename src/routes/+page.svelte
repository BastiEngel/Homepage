<script lang="ts">
	import Nav from '$lib/components/Nav.svelte';
	import Hero from '$lib/components/Hero.svelte';
	import GarlandLine from '$lib/components/GarlandLine.svelte';
	import GarlandKeytags from '$lib/components/GarlandKeytags.svelte';
	import ProjectSection from '$lib/components/ProjectSection.svelte';

	import ContactForm from '$lib/components/ContactForm.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import { about, archive, featured, site } from '$lib/content';
	import { playsIntro } from '$lib/utils/swirl';
	import type { Rail } from '$lib/keytags/slide';
	import type { GarlandPoint } from '$lib/types';

	const sections = [...featured, archive, about];

	let garlandPoints = $state<GarlandPoint[]>([]);
	let rail: Rail | undefined = $state.raw();
	let innerWidth = $state(1440);

	// The line flies in first, then the keys slide down on it
	const intro = playsIntro();
	let laid = $state(false);

	function handleGarlandPoints(points: GarlandPoint[], line: Rail) {
		rail = line;
		garlandPoints = points;
	}
</script>

<svelte:window bind:innerWidth={innerWidth} />

<Nav />

<!-- Clipped sideways: the transparent edges of the tag images are wider than a phone -->
<main class="relative overflow-x-clip">
	<h1 class="sr-only">{site.name} – {site.title}</h1>

	<!-- Garland SVG line spanning the full page -->
	<GarlandLine
		onpoints={handleGarlandPoints}
		featuredCount={sections.length}
		{intro}
		onlaid={() => (laid = true)}
	/>

	<!-- Garland tags hanging from the line -->
	<GarlandKeytags {sections} points={garlandPoints} viewportWidth={innerWidth} {rail} {intro} {laid} />

	<Hero />


	<div class="mt-20">
		{#each sections as project, i}
			<ProjectSection {project} index={i} />
		{/each}
	</div>

	<ContactForm />
</main>

<Footer />
