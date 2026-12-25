<script lang="ts">
	import '../app.css';
	import { site } from '$lib/content';
	import { generateCssVars } from '$lib/utils/theme';
	import { base } from '$app/paths';
	import { onNavigate } from '$app/navigation';
	import FontConsentBanner from '$lib/components/FontConsentBanner.svelte';

	let { children } = $props();

	const cssVars = generateCssVars();

	// View Transitions API — instant-feeling page navigation
	onNavigate((navigation) => {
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
	<meta property="og:image" content="{site.url}{base}/images/og-image.jpg" />
	<meta property="og:url" content={site.url} />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

{@render children()}

<FontConsentBanner />
