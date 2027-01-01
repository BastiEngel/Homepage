<script lang="ts">
	import type { Project } from '$lib/types';
	import { responsive } from '$lib/content';
	import { registerScaleTile } from '$lib/utils/tileScaleEffect';
	import { base } from '$app/paths';
	import { preloadCode } from '$app/navigation';
	import { flyIn } from '$lib/archive/fly-in';

	interface Props {
		project: Project;
		index?: number;
	}

	let { project, index = 0 }: Props = $props();

	const reversed = index % 2 === 0;
	const cover = responsive(project.tile, '(min-width: 1024px) 680px, 100vw');
	const dark = project.tileDark && responsive(project.tileDark, '(min-width: 1024px) 680px, 100vw');
	const phone = project.tilePhone && responsive(project.tilePhone, '100vw');
	const phoneDark = project.tilePhoneDark && responsive(project.tilePhoneDark, '100vw');
	const PHONE = '(max-width: 767px) and (orientation: portrait)';
	const isArchiveTile = project.id === 'archive';
	const projectHref = isArchiveTile ? `${base}/archive` : `${base}/projects/${project.id}`;

	let rowEl: HTMLElement | undefined = $state();
	let pictureEl: HTMLImageElement | undefined = $state();

	// Into the picture, the archive opens behind it
	function onArchiveClick(event: MouseEvent) {
		if (event.metaKey || event.ctrlKey || event.shiftKey || !pictureEl?.naturalWidth) return;
		onArchiveNear();
		const isDark = matchMedia('(prefers-color-scheme: dark)').matches;
		const [light, dark] = matchMedia(PHONE).matches ? [project.tilePhone, project.tilePhoneDark] : [project.tile, project.tileDark];
		flyIn(pictureEl, (isDark && dark) || light || project.tile);
	}

	// The 3D view is big, it starts loading when somebody is about to open it
	function onArchiveNear() {
		preloadCode(projectHref);
		import('$lib/archive/stairs');
	}

	// Continuous scroll-linked scale (see tileScaleEffect.ts) — all project
	// tiles share ONE batched read/write loop instead of each running its
	// own, which was causing layout-thrashing stutter (every tile's rAF
	// callback read its own rect then wrote its own transform, interleaved
	// with every other tile's read/write in the same frame). Image and text
	// are scaled as a single rigid unit (the whole row, not each child
	// separately) so the gap between them stays visually constant instead
	// of growing as each shrinks toward its own center.
	$effect(() => {
		if (!rowEl) return;
		return registerScaleTile(rowEl);
	});
</script>

{#if project.id === 'about'}
	<section id={project.id} class="relative z-[6] px-6 py-10 md:px-12 lg:py-16">
		<div bind:this={rowEl} class="about-row mx-auto flex max-w-3xl justify-center lg:max-w-5xl">
			<div class="project-tile relative overflow-hidden rounded-2xl">
				<a href="{base}/about">
					<img
						{...cover}
						alt="{project.name} cover"
						loading="lazy"
						decoding="async"
						class="aspect-[3/2] w-full object-cover"
					/>
					<h2 class="about-title">{project.name}</h2>
				</a>
				<div class="bevel-edge"></div>
			</div>
		</div>
	</section>
{:else}
	<section id={project.id} class="relative z-[6] px-6 py-10 md:px-12 lg:py-16">
		<div
			bind:this={rowEl}
			class="project-row mx-auto grid max-w-3xl grid-cols-1 items-start gap-3 md:gap-10 lg:max-w-5xl lg:gap-16"
			style="--cols: {reversed ? '1fr 1.28fr' : '1.28fr 1fr'};"
		>
			<!-- Image -->
			<div
				class="project-tile overflow-hidden rounded-2xl"
				class:lg:order-2={reversed}
			>
				<a
					href={projectHref}
					data-sveltekit-reload={isArchiveTile ? undefined : true}
					onclick={isArchiveTile ? onArchiveClick : undefined}
					onpointerenter={isArchiveTile ? onArchiveNear : undefined}
				>
					<picture>
						{#if phoneDark}<source media="{PHONE} and (prefers-color-scheme: dark)" srcset={phoneDark.srcset} sizes={phoneDark.sizes} />{/if}
						{#if phone}<source media={PHONE} srcset={phone.srcset} sizes={phone.sizes} />{/if}
						{#if dark}<source media="(prefers-color-scheme: dark)" srcset={dark.srcset} sizes={dark.sizes} />{/if}
						<img
							bind:this={pictureEl}
							{...cover}
							alt="{project.name} cover"
							loading="lazy"
							decoding="async"
							class="aspect-[3/2] w-full object-cover"
							class:archive-tile={isArchiveTile}
							style={isArchiveTile ? 'view-transition-name: archive-hero;' : ''}
						/>
					</picture>
				</a>
				<div class="bevel-edge"></div>
			</div>

			<!-- Text column -->
			<div class="flex flex-col justify-start" class:lg:order-1={reversed}>
				<a href={projectHref} data-sveltekit-reload={isArchiveTile ? undefined : true} class="project-text-link text-text no-underline">
					<h2 class="project-title">{project.name}</h2>
					<p class="text-text text-base lg:text-lg">
						{project.description}
					</p>
				</a>
			</div>
		</div>
	</section>
{/if}

<style>
	section > div:first-child {
		@media (min-width: 1024px) {
			grid-template-columns: var(--cols);
		}
	}

	/* The whole box in front */
	@media (max-width: 767px) and (orientation: portrait) {
		.archive-tile {
			aspect-ratio: 1;
			object-position: 50% 38%;
		}
	}

	.project-row {
		transform-origin: top center;
		will-change: transform;
	}

	.about-row .project-tile {
		width: 100%;
	}

	@media (min-width: 1024px) {
		.about-row .project-tile {
			width: calc((100% - 4rem) * 1.28 / 2.28);
		}
	}

	.about-title {
		position: absolute;
		left: 2rem;
		bottom: 2rem;
		margin: 0;
		font-family: var(--font-body);
		font-weight: 700;
		font-size: 1.25rem;
		color: #fff;
	}

	@media (max-width: 767px) {
		.about-title {
			left: 1.25rem;
			bottom: 1.25rem;
		}
	}

	.project-tile {
		position: relative;
		box-shadow: 0 15px 50px rgba(0, 0, 0, 0.35), 0 5px 15px rgba(0, 0, 0, 0.2);
		/* Align to the x-height of the adjacent title. Verified visually in
		   the browser by overlaying marker lines against the rendered glyphs
		   (an inline-span bounding rect reflects the line box, not the glyph
		   ink, so that approach gave a false reading) — 17px below the
		   heading's own box top lines up with the top of its lowercase
		   letters. */
		margin-top: 17px;
	}

	.project-title {
		font-family: var(--font-body);
		font-weight: 700;
		font-size: 32.36px;
		line-height: 48.54px; /* 1.5 × 32.36px */
	}

	@media (max-width: 767px) {
		.project-title {
			font-size: 24px;
			line-height: 36px;
		}
	}

	.bevel-edge {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		pointer-events: none;
		border: none;
	}

	.project-text-link {
		display: block;
		transition: opacity 0.2s;
	}

	.project-text-link:hover {
		opacity: 0.7;
	}
</style>
