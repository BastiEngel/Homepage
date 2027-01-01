<script lang="ts">
	import { onMount } from 'svelte';
	import Nav from '$lib/components/Nav.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import ProjectHeroPath from '$lib/components/ProjectHeroPath.svelte';
	import MyzelfusionHeroPath from '$lib/components/MyzelfusionHeroPath.svelte';
	import GalleryCarousel from '$lib/components/GalleryCarousel.svelte';
	import RestartButton from '$lib/components/RestartButton.svelte';
	import GrassGrowth from '$lib/components/GrassGrowth.svelte';
	import { scrollReveal, revealCard } from '$lib/utils/scrollAnimation';
	import { lazyAutoplay } from '$lib/utils/lazyVideo';
	import { lineColor } from '$lib/keytags/colors';
	import { browser } from '$app/environment';
	import { base } from '$app/paths';
	import { clearHandoff, continueAt, takeOver, takeOverScript } from '$lib/archive/handoff';
	import { largest, responsive } from '$lib/content';
	import type { BlockText, ProjectBlock } from '$lib/types';

	let { data } = $props();
	const project = data.project;

	const handoff = browser ? takeOver(project.id) : undefined;
	let heroVideo = $state<HTMLVideoElement>();
	let lightboxSrc = $state('');
	let fromArchive = $state(false);
	// The link at the end of the page takes over
	let endLink = $state<HTMLAnchorElement>();
	let atEnd = $state(false);

	onMount(() => {
		fromArchive = document.referrer.replace(/\/$/, '') === `${location.origin}${base}/archive`;
		if (handoff && heroVideo) continueAt(heroVideo, handoff.time);
		clearHandoff();
		if (!endLink) return;
		const observer = new IntersectionObserver(([{ boundingClientRect }]) => (atEnd = boundingClientRect.top < innerHeight));
		observer.observe(endLink);
		return () => observer.disconnect();
	});

	// Back to the same place on the stair, a link alone would start at its top
	function backToArchive(event: MouseEvent) {
		if (!fromArchive || event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		history.back();
	}

	const blocks = project.blocks.filter((b) => b.layout !== 'floating' && b.layout !== 'end-gallery');
	const floating = project.blocks.filter((b) => b.layout === 'floating');
	const endGalleries = project.blocks.filter((b) => b.layout === 'end-gallery');
	const heroPath = project.heroPath;

	const CONTENT_SIZES = '(min-width: 1216px) 1344px, 120vw';
	const HALF_SIZES = '(min-width: 768px) 648px, 120vw';

	const isVideoFile = (src: string) => /\.(mp4|webm|mov)$/.test(src);
	const spaceStyle = (space?: string) =>
		space === 'more' ? 'padding-top: 2rem' : space === 'less' ? 'margin-top: -1rem' : '';

</script>

{#snippet blockText({ heading, text }: BlockText)}
	{#if heading}
		<p class="text-text text-base lg:text-lg" style="font-weight: 700;">{heading}</p>
	{/if}
	{#if text}
		<p class="text-text whitespace-pre-line text-base lg:text-lg">{text}</p>
	{/if}
{/snippet}

{#snippet floatingMedia({ image = '', imageFallback, alt = '' }: ProjectBlock)}
	{#if isVideoFile(image)}
		<video use:lazyAutoplay preload="none" loop muted playsinline class="fullwidth-bg-img">
			<source src="{base}{image}" type={image.endsWith('.mov') ? 'video/mp4; codecs=hvc1' : undefined} />
			{#if imageFallback}
				<source src="{base}{imageFallback}" type="video/webm; codecs=vp9" />
			{/if}
		</video>
	{:else}
		<img {...responsive(image, '85vw')} {alt} loading="lazy" class="fullwidth-bg-img" />
	{/if}
{/snippet}

{#snippet tile(block: ProjectBlock, i: number, sizes: string)}
	{@const image = block.image ?? ''}
	<div class="content-tile" use:revealCard style={block.aspect ? `aspect-ratio: ${block.aspect}` : ''}>
		{#if isVideoFile(image)}
			<video src="{base}{image}" use:lazyAutoplay preload="none" loop muted playsinline class="content-img"></video>
			<RestartButton />
		{:else}
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
			<img
				{...responsive(image, sizes)}
				alt={block.alt ?? `${project.name} detail ${i + 1}`}
				loading="lazy"
				decoding="async"
				class={['content-img', block.aspect && (block.aspect === 'auto' ? 'natural' : 'no-parallax'), block.zoom && 'lightbox-trigger']}
				style="{block.contain ? 'object-fit: contain; object-position: center 77%;' : ''}{block.focus ? `object-position: ${block.focus};` : ''}"
				onclick={block.zoom ? () => (lightboxSrc = largest(image)) : undefined}
			/>
		{/if}
	</div>
{/snippet}

<Nav />

{#if fromArchive && !atEnd}
	<a href="{base}/archive" class="back-pill back-to-archive" onclick={backToArchive}><span aria-hidden="true">←</span> back to archive</a>
{/if}

<main class="relative overflow-x-clip pt-16">
	{#if heroPath?.style === 'mycelium'}
		<MyzelfusionHeroPath src={heroPath.src} color={lineColor(project.id)} topOffset={heroPath.top} pathScale={heroPath.scale} pathScaleY={heroPath.scaleY} />
	{:else if heroPath}
		<ProjectHeroPath src={heroPath.src} color={lineColor(project.id)} topOffset={heroPath.top} pathScale={heroPath.scale} pathScaleX={heroPath.scaleX} revealSpeed={heroPath.speed} follow={heroPath.follow} wave={heroPath.wave} />
	{/if}
	<!-- Hero + GIF: outside z-[2] so mix-blend-mode blends with body background -->
	<div class="hero-gif-wrapper">
		<section class="hero-media hero-z">
			{#if project.coverType === 'video'}
				<video
					bind:this={heroVideo}
					src="{base}{project.cover}"
					use:lazyAutoplay
					preload="none"
					loop
					muted
					playsinline
					poster={handoff?.frame ?? base + project.tile}
					class="hero-cover"
				></video>
				{@html takeOverScript(project.id)}
				<RestartButton />
			{:else}
				<img
					{...responsive(project.cover, '100vw')}
					alt="{project.name} cover"
					class="hero-cover"
				/>
			{/if}
		</section>

		{#each floating as block}
			<div class="fullwidth-bg-section">
				{@render floatingMedia(block)}
			</div>
		{/each}
	</div>

	{#if project.onlyLink}
		<div class="scaled relative z-[2] flex justify-center px-6 py-24">
			<h1 class="sr-only">{project.name}</h1>
			<a href={project.link} target="_blank" rel="noopener noreferrer" class="back-pill">
				<span>go to project website</span>
				<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
				</svg>
			</a>
		</div>
	{:else}
	<!-- Content: z-[2] renders above GIF -->
	<div class="scaled relative z-[2]" class:has-fullwidth-bg={floating.length > 0}>
	<!-- Project info -->
	<section class="relative px-6 pt-12 pb-6 md:px-12 lg:pt-20 lg:pb-10">
		<div class="mx-auto max-w-4xl" use:scrollReveal>
			<h1 class="text-text project-heading">
				{project.name}
			</h1>

			{#if project.description}
				<p class="text-text mt-2 max-w-3xl text-base lg:text-lg">
					{project.description}
				</p>
			{/if}

			{#if project.subtitle}
				<p class="text-text-muted mt-2 whitespace-pre-line text-sm project-light">{project.subtitle}</p>
			{/if}

			{#if project.link}
				<a
					href={project.link}
					target="_blank"
					rel="noopener noreferrer"
					class="text-line hover:opacity-70 mt-6 inline-flex items-center gap-2 text-sm transition-opacity"
				>
					view live project
					<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
					</svg>
				</a>
			{/if}
		</div>
	</section>

	<!-- Mobile: floating media inline between header and first content block -->
	{#each floating as block}
		<div class="mobile-fullwidth-bg">
			{@render floatingMedia(block)}
		</div>
	{/each}

	<!-- Content blocks — image + text -->
	{#each blocks as block, i}
		<section class="content-block-section relative px-6 md:px-12" class:first-content-block={floating.length > 0 && i === 0} style={spaceStyle(block.space)}>
			{#if block.layout === 'gallery'}
				{@const images = block.images ?? []}
				{#if block.after.heading || block.after.text}
					<div class="mx-auto max-w-4xl" class:mb-24={images.length > 0} class:mb-8={images.length === 0} use:scrollReveal={{ delay: 180 }}>
						{@render blockText(block.after)}
					</div>
				{/if}
				{#if images.length > 0}
					<div class="-mx-6 md:-mx-12" style="margin-bottom: -40px">
						<GalleryCarousel {images} projectName={project.name} size={block.large ? 'large' : 'default'} />
					</div>
				{/if}
			{:else if block.layout === 'image-left'}
				<div class="mx-auto max-w-4xl">
					<div class="image-left-grid mb-16">
						{@render tile(block, i, HALF_SIZES)}
						<div class="image-left-text" use:scrollReveal={{ delay: 180 }}>
							{@render blockText(block.after)}
						</div>
					</div>
				</div>
			{:else if block.layout === 'portrait-pair' || block.layout === 'landscape-pair'}
				{@const kind = block.layout === 'portrait-pair' ? 'portrait' : 'landscape'}
				<div class="mx-auto max-w-4xl">
					<div class="portrait-pair-grid mb-8">
						{#each block.images ?? [] as img, j}
							<div class="content-tile {kind}-tile" use:revealCard>
								<img {...responsive(img, HALF_SIZES)} alt="{project.name} {kind} {j + 1}" loading="lazy" decoding="async" class="content-img" />
							</div>
						{/each}
					</div>
				</div>
			{:else}
				<div class="mx-auto max-w-4xl">
					{#if block.before.heading || block.before.text}
						<div class="mx-auto mb-8 max-w-4xl" use:scrollReveal={{ delay: 180 }}>
							{@render blockText(block.before)}
						</div>
					{/if}
					{@render tile(block, i, CONTENT_SIZES)}
					{#if block.after.heading || block.after.text}
						<div class="mx-auto mt-8 mb-8 max-w-4xl" use:scrollReveal={{ delay: 180 }}>
							{@render blockText(block.after)}
						</div>
					{:else}
						<div class="mb-8"></div>
					{/if}
				</div>
			{/if}
		</section>
	{/each}

	<!-- Scrolling gallery -->
	{#each endGalleries as block}
		<section class="relative pt-12 pb-0 lg:pt-20">
			<GalleryCarousel images={block.images ?? []} projectName={project.name} />
		</section>
	{/each}

	<!-- Credits -->
	{#if project.credits}
		<section class="relative px-6 mt-28 md:px-12">
			<div class="mx-auto max-w-4xl" use:scrollReveal>
				<p class="text-text whitespace-pre-line text-center text-base lg:text-lg project-light">{project.credits}</p>
			</div>
		</section>
	{/if}

	<div class="flex justify-center py-24">
		<a
			href="{base}/{fromArchive ? 'archive' : ''}"
			bind:this={endLink}
			class="back-pill"
			onclick={backToArchive}
		>
			<span>back to {fromArchive ? 'archive' : 'projects'}</span>
			<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
			</svg>
		</a>
	</div>
	</div><!-- /z-[2] over GIF -->
	{/if}

	{#if project.grass}
		<div class="scaled">
			<GrassGrowth />
		</div>
	{/if}
</main>

{#if lightboxSrc}
	<div class="lightbox-overlay" role="button" tabindex="0" onclick={() => lightboxSrc = ''} onkeydown={(e) => e.key === 'Escape' && (lightboxSrc = '')}>
		<img src={lightboxSrc} alt="fullscreen" class="lightbox-img" />
	</div>
{/if}

<Footer />

<style>
	.scaled {
		zoom: var(--project-scale);
	}

	.hero-media {
		width: 100%;
	}

	.hero-cover {
		width: 100%;
		height: auto;
		display: block;
	}

	/* Content block images — uniform aspect ratio with crop */
	.content-tile {
		position: relative;
		width: 100%;
		aspect-ratio: 3 / 2;
		border-radius: 0.75rem;
		overflow: hidden;
		box-shadow: 0 10px 40px rgba(0, 0, 0, 0.25), 0 4px 12px rgba(0, 0, 0, 0.15);
	}

	/* Frosted glass overlay — always present, dissolves when .is-revealed is added */
	.content-tile::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 10;
		border-radius: inherit;
		background: rgba(200, 215, 230, 0.3);
		backdrop-filter: blur(18px);
		-webkit-backdrop-filter: blur(18px);
		transition:
			opacity 1.0s cubic-bezier(0.22, 1, 0.36, 1) 0.12s,
			backdrop-filter 1.0s cubic-bezier(0.22, 1, 0.36, 1) 0.12s,
			-webkit-backdrop-filter 1.0s cubic-bezier(0.22, 1, 0.36, 1) 0.12s;
		pointer-events: none;
	}

	/* :global() prevents Svelte from stripping this as "unused" (class added via JS) */
	.content-tile:global(.is-revealed)::before {
		opacity: 0;
		backdrop-filter: blur(0px);
		-webkit-backdrop-filter: blur(0px);
	}

	.content-img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	/* Parallax on content images — CSS scroll-driven, GPU-composited, zero JS */
	@supports (animation-timeline: view()) {
		.content-img {
			height: 120%;
			margin-top: -10%;
			will-change: transform;
			animation: parallax-img linear both;
			animation-timeline: view(block);
			animation-range: entry 0% exit 100%;
		}
	}

	@supports (animation-timeline: view()) {
		.content-img.no-parallax {
			height: 100%;
			margin-top: 0;
			animation: none;
		}
	}

	/* Natural aspect ratio — image determines tile height, no crop */
	.content-tile:has(.natural) {
		aspect-ratio: auto;
	}

	.content-img.natural {
		height: auto;
		object-fit: initial;
	}

	@supports (animation-timeline: view()) {
		.content-img.natural {
			height: auto;
			margin-top: 0;
			animation: none;
		}
	}

	@keyframes parallax-img {
		from { transform: translateY(10%); }
		to   { transform: translateY(-10%); }
	}

	.hero-gif-wrapper {
		position: relative;
	}

	/* hero-media gets its own z-index so it stays above HeroPath on projects that use it */
	.hero-z {
		position: relative;
		z-index: 2;
	}

	.first-content-block {
		margin-top: 18rem;
	}

	.fullwidth-bg-section {
		position: absolute;
		top: 92%;
		left: 0;
		width: 100%;
		pointer-events: none;
	}

	.fullwidth-bg-img {
		width: 85%;
		height: auto;
		display: block;
		margin: 0 auto;
		mix-blend-mode: multiply;
	}

	/* Black lines would disappear on the dark page, so turn them light and keep the hue */
	@media (prefers-color-scheme: dark) {
		.fullwidth-bg-img {
			mix-blend-mode: normal;
			filter: invert(1) hue-rotate(180deg);
		}
	}

	.image-left-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 2rem;
		align-items: start;
	}

	.portrait-pair-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 2rem;
	}

	.portrait-tile {
		aspect-ratio: 2/3;
	}

	.landscape-tile {
		aspect-ratio: 3/2;
	}

	.image-left-text {
		display: flex;
		flex-direction: column;
		gap: 0;
		margin-top: -0.55rem;
	}

	@media (max-width: 767px) {
		.image-left-grid {
			grid-template-columns: 1fr;
		}
	}

	.lightbox-trigger {
		cursor: zoom-in;
	}

	.lightbox-overlay {
		position: fixed;
		inset: 0;
		z-index: 1000;
		background: rgba(0, 0, 0, 0.9);
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: zoom-out;
	}

	.lightbox-img {
		max-width: 95vw;
		max-height: 95vh;
		object-fit: contain;
		border-radius: 0.5rem;
	}

	.project-heading {
		font-family: var(--font-body);
		font-weight: 700;
		font-size: 52.358px;
		line-height: calc(2 * 32.36px); /* 2 baseline units */
	}

	@media (max-width: 767px) {
		.project-heading {
			font-size: 34px;
			line-height: 1.2;
		}
	}

	.project-light {
		font-weight: 300;
		font-style: italic;
	}

	.mobile-fullwidth-bg {
		display: none;
	}

	@media (max-width: 767px) {
		.has-fullwidth-bg {
			padding-top: 0;
		}
		.fullwidth-bg-section {
			display: none;
		}
		.mobile-fullwidth-bg {
			display: block;
			width: 85%;
			margin: -3rem auto 2rem;
		}
		.first-content-block {
			margin-top: 0;
		}
	}
</style>
