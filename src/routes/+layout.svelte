<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { about, archive, site } from '$lib/content';
	import { generateCssVars } from '$lib/utils/theme';
	import { onNavigate } from '$app/navigation';
	import { flying } from '$lib/archive/fly-in';

	let { children } = $props();

	const cssVars = generateCssVars();

	// What search engines show of each page
	const path = $derived(page.route.id?.replace('[id]', page.params.id ?? '') ?? '/');
	const shown = $derived.by(() => {
		if (page.data.project) return page.data.project;
		if (path === '/about') return { name: 'About', description: about.text.split('\n')[0] };
		if (path === '/archive') return archive;
		if (path === '/imprint') return { name: 'Imprint' };
		if (path === '/privacy') return { name: 'Privacy policy' };
		return { description: site.description };
	});
	const title = $derived(shown.name ? `${shown.name} – ${site.name}` : `${site.name} – ${site.title}`);
	const description = $derived(shown.description?.replace(/"/g, ''));

	// View Transitions API — instant-feeling page navigation
	onNavigate((navigation) => {
		// The main page stays until the picture of the archive covers it
		const growing = flying();
		if (growing) return growing.then(() => {});
		if (!document.startViewTransition) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	{@html `<style>${cssVars}</style>`}
	<title>{title}</title>
	<link rel="canonical" href="{site.url}{path}" />
	<meta property="og:title" content={title} />
	{#if description}
		<meta name="description" content={description} />
		<meta property="og:description" content={description} />
	{/if}
	<meta property="og:image" content="{site.url}/images/og-image.jpg" />
	<meta property="og:url" content="{site.url}{path}" />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

{@render children()}
