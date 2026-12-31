<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { fade } from 'svelte/transition';
	import { base } from '$app/paths';
	import { handOver } from '$lib/archive/handoff';
	import { largest } from '$lib/content';
	import type { ArchiveBox, createStairs } from '$lib/archive/stairs';
	import type { Box, Project } from '$lib/types';

	interface Props {
		/** Newest first, a box without a project page only shows its content. */
		entries: { project: Project | Box; page?: Project }[];
	}

	let { entries }: Props = $props();

	const SCROLL_PER_BOX = 620;
	// An open box closes when the page is scrolled further than this
	const SCROLL_TO_CLOSE = 40;
	// So often the scene is built again when the graphics card has dropped it
	const ATTEMPTS = 3;

	let spacerEl: HTMLDivElement;
	let stageEl: HTMLDivElement;
	let canvasEl = $state<HTMLCanvasElement>();
	let stairs: ReturnType<typeof createStairs> | undefined;
	let attempt = $state(1);
	let ready = $state(false);
	let failed = $state(false);
	let pointing = $state(false);
	// While a box is open or on its way
	let away = $state(false);
	let opening = -1;
	let runs = 0;
	let opened = false;
	let openedAt = 0;

	const href = (page: Project) => `${base}/projects/${page.id}`;

	const boxes = $derived(
		entries.map(({ project, page }, i): ArchiveBox => {
			const isVideo = page?.coverType === 'video';
			const poster = isVideo ? page?.tile : (page?.cover ?? project.tile);
			return {
				project,
				number: entries.length - i,
				sources: {
					poster: poster && largest(poster),
					video: isVideo ? base + page?.cover : undefined,
					stay: !page
				}
			};
		})
	);

	function updateScroll(jump = false) {
		if (opening >= 0 && !entries[opening].page && Math.abs(scrollY - openedAt) > SCROLL_TO_CLOSE) close();
		const distance = spacerEl.offsetHeight - stageEl.offsetHeight;
		const scrolled = -spacerEl.getBoundingClientRect().top;
		stairs?.scrollTo(distance > 0 ? Math.min(1, Math.max(0, scrolled / distance)) : 0, jump);
	}

	async function open(index: number) {
		if (opening >= 0) return;
		const { project, page } = entries[index];
		opening = index;
		away = true;
		const run = ++runs;
		openedAt = scrollY;
		pointing = false;
		if (stairs && !(page && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
			const video = await stairs.open(index);
			// Closed again in the meantime
			if (run !== runs) return;
			if (page && video) handOver(project.id, video);
		}
		// A full page load like all other project links, the project pages rely on it
		if (page) location.assign(href(page));
		else opened = true;
	}

	function close(jump = false) {
		opening = -1;
		runs++;
		opened = away = false;
		stairs?.close(jump);
	}

	function onLinkClick(event: MouseEvent, index: number) {
		if (event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		open(index);
	}

	function onPointerMove(event: PointerEvent) {
		if (event.pointerType === 'touch' || !stairs || opening >= 0) return;
		const index = stairs.pick(event.clientX, event.clientY);
		pointing = index >= 0;
		stairs.hover(index);
		stairs.turn((event.clientX / innerWidth) * 2 - 1);
	}

	function onPointerLeave() {
		pointing = false;
		stairs?.hover(-1);
		stairs?.turn(0);
	}

	function onClick(event: MouseEvent) {
		if (opened) return close();
		const index = stairs?.pick(event.clientX, event.clientY) ?? -1;
		if (index >= 0) open(index);
	}

	function onKey({ key }: KeyboardEvent) {
		if (key === 'Escape' && opening >= 0) close();
	}

	function onFocus(event: FocusEvent, index: number) {
		if (!(event.target as HTMLElement).matches(':focus-visible')) return;
		window.scrollTo({ top: spacerEl.offsetTop + index * SCROLL_PER_BOX, behavior: 'instant' });
		stairs?.hover(index);
	}

	// The browser's back button can bring this page back as it was left
	function onPageShow(event: PageTransitionEvent) {
		if (event.persisted) close(true);
	}

	onMount(() => {
		let destroyed = false;
		const darkMode = matchMedia('(prefers-color-scheme: dark)');
		const updateColors = () => stairs?.setDark(darkMode.matches);
		darkMode.addEventListener('change', updateColors);
		let first = true;
		const observer = new ResizeObserver(() => {
			stairs?.resize(stageEl.clientWidth, stageEl.clientHeight);
			updateScroll(first);
			first = false;
		});

		async function start() {
			const { createStairs } = await import('$lib/archive/stairs');
			if (destroyed || !canvasEl) return;
			stairs = createStairs(canvasEl, boxes, { onLost });
			updateColors();
			first = true;
			observer.disconnect();
			observer.observe(stageEl);
			ready = true;
		}

		// Browsers drop the 3D view at times, e.g. in the background, it would stay white then
		async function onLost() {
			const page = opening >= 0 ? entries[opening].page : undefined;
			stairs?.dispose();
			stairs = undefined;
			ready = false;
			if (page) return location.assign(href(page));
			opening = -1;
			runs++;
			opened = away = false;
			if (attempt >= ATTEMPTS) {
				failed = true;
				return;
			}
			// A lost canvas can't be used again
			attempt++;
			await tick();
			start().catch(() => (failed = true));
		}

		start().catch(() => (failed = true));

		return () => {
			destroyed = true;
			observer.disconnect();
			darkMode.removeEventListener('change', updateColors);
			stairs?.dispose();
		};
	});
</script>

<svelte:window onscroll={() => updateScroll()} onpageshow={onPageShow} onkeydown={onKey} />

<div bind:this={spacerEl} style="height: calc(100svh + {(entries.length - 1) * SCROLL_PER_BOX}px)">
	<div bind:this={stageEl} class="stage" data-ready={ready || failed || undefined}>
		{#key attempt}
			<canvas
				bind:this={canvasEl}
				class:ready
				class:pointing
				aria-hidden="true"
				onpointermove={onPointerMove}
				onpointerleave={onPointerLeave}
				onclick={onClick}
			></canvas>
		{/key}
		{#if away}
			<button class="back-pill back-to-archive" onclick={() => close()} transition:fade={{ duration: 250 }}>
				<span aria-hidden="true">←</span> back to archive
			</button>
		{/if}
		<!-- For keyboards and screen readers, and visible if 3D isn't available -->
		<ul class={failed ? 'fallback' : 'sr-only'}>
			{#each entries as { project, page }, i}
				<li>
					{#if page}
						<a
							href={href(page)}
							onclick={(event) => onLinkClick(event, i)}
							onfocus={(event) => onFocus(event, i)}
							onblur={() => stairs?.hover(-1)}
						>
							{project.name}
						</a>
					{:else if failed}
						{project.name}
					{:else}
						<button
							onclick={() => (opened ? close() : open(i))}
							onfocus={(event) => onFocus(event, i)}
							onblur={() => stairs?.hover(-1)}
						>
							{project.name}
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
</div>

<style>
	.stage {
		position: sticky;
		top: 0;
		height: 100svh;
		overflow: hidden;
		view-transition-name: archive-hero;
	}

	canvas {
		display: block;
		width: 100%;
		height: 100%;
		opacity: 0;
		transition: opacity 0.4s;
	}

	canvas.ready {
		opacity: 1;
	}

	canvas.pointing {
		cursor: pointer;
	}

	.fallback {
		position: absolute;
		inset: 7rem 1.5rem 1.5rem;
		overflow-y: auto;
		font-size: 1.5rem;
		line-height: 2;
	}

	.fallback a {
		text-decoration: underline;
	}
</style>
