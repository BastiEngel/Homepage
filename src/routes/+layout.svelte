<script lang="ts">
	import '../app.css';
	import { site } from '$lib/content';
	import { generateCssVars } from '$lib/utils/theme';
	import { onNavigate } from '$app/navigation';
	import { flying } from '$lib/archive/fly-in';

	let { children } = $props();

	const cssVars = generateCssVars();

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
	<title>{site.name} – {site.title}</title>
	<meta name="description" content={site.description} />
	<meta property="og:title" content="{site.name} – {site.title}" />
	<meta property="og:description" content={site.description} />
	<meta property="og:image" content="{site.url}/images/og-image.jpg" />
	<meta property="og:url" content={site.url} />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

{@render children()}
