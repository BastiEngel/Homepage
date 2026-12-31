<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { fade } from 'svelte/transition';
	import { afterNavigate, beforeNavigate, pushState, replaceState } from '$app/navigation';
	import { base } from '$app/paths';
	import { page as route } from '$app/state';
	import { archiveBoxes, type Entry } from '$lib/archive/entries';
	import { land } from '$lib/archive/fly-in';
	import { handOver } from '$lib/archive/handoff';
	import { PLACE_KEY } from '$lib/archive/place';
	import type { createStairs } from '$lib/archive/stairs';
	import type { Project } from '$lib/types';

	interface Props {
		/** Newest first. */
		entries: Entry[];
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

	const boxes = $derived(archiveBoxes(entries));

	let website = $state<string>();
	// Projects with a 3D scan that can hang above the box
	const SCANS = ['skinned', 'skinned-2'];
	let shown = $state(-1);
	let scanning = $state(false);
	const scan = $derived(SCANS.includes(entries[shown]?.project.id));
	// The other box of a project that has two, they are named 1/2 and 2/2
	const series = (name = '') => name.match(/^(.+) \d\/\d$/)?.[1];
	const partner = $derived.by(() => {
		const name = series(entries[shown]?.project.name);
		return name ? entries.findIndex(({ project }, i) => i !== shown && series(project.name) === name) : -1;
	});

	// Phones also show what is above the visible part, there has to be some of the page for that
	const above = () => -(canvasEl?.offsetTop ?? 0);
	const scrollOf = (index: number) => spacerEl.offsetTop + above() + index * SCROLL_PER_BOX;

	function updateScroll(jump = false) {
		if (opening >= 0 && !entries[opening].page && Math.abs(scrollY - openedAt) > SCROLL_TO_CLOSE) {
			close();
			// Going back would also jump back to where the box was opened
			replaceState('', { closed: true });
		}
		const distance = (entries.length - 1) * SCROLL_PER_BOX;
		const scrolled = -spacerEl.getBoundingClientRect().top - above();
		stairs?.scrollTo(distance > 0 ? Math.min(1, Math.max(0, scrolled / distance)) : 0, jump);
	}

	// At the very top the room would end below the status bar, it looks the same a bit further down
	function onScrollEnd() {
		if (opening < 0 && scrollY < scrollOf(0)) window.scrollTo({ top: scrollOf(0), behavior: 'instant' });
	}

	async function open(index: number) {
		if (opening >= 0) return;
		const { project, page } = entries[index];
		opening = shown = index;
		away = true;
		website = 'website' in project ? project.website : undefined;
		const run = ++runs;
		openedAt = scrollY;
		pointing = false;
		if (!page) {
			// The browser's back button closes the box
			const { box, closed } = route.state;
			if (box === undefined && !closed) pushState('', { box: index });
			else if (box !== index) replaceState('', { box: index });
		}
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
		opened = away = scanning = false;
		stairs?.close(jump);
	}

	function leave() {
		close();
		if (route.state.box !== undefined) history.back();
	}

	// Back and forward in the browser
	let skip = false;
	$effect(() => {
		const { box, closed } = route.state;
		untrack(() => {
			if (box !== undefined) {
				if (box !== opening) goTo(box);
			} else if (!closed) {
				if (opening >= 0 && !entries[opening].page) close();
				// The box was closed already, so this step would do nothing
				if (skip) history.back();
			}
			skip = !!closed;
		});
	});

	// The coat hangs above the box again and keeps turning
	function look(on: boolean) {
		scanning = on;
		stairs?.scan(on);
	}

	// The camera moves over while this box closes
	function goTo(index: number) {
		close();
		window.scrollTo({ top: scrollOf(index), behavior: 'instant' });
		open(index);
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
		if (scanning) return look(false);
		if (opened) return leave();
		const index = stairs?.pick(event.clientX, event.clientY) ?? -1;
		if (index >= 0) open(index);
	}

	function onKey({ key }: KeyboardEvent) {
		if (key !== 'Escape' || opening < 0) return;
		if (scanning) look(false);
		else leave();
	}

	function onFocus(event: FocusEvent, index: number) {
		if (!(event.target as HTMLElement).matches(':focus-visible')) return;
		window.scrollTo({ top: scrollOf(index), behavior: 'instant' });
		stairs?.hover(index);
	}

	// The browser's back button can bring this page back as it was left
	function onPageShow(event: PageTransitionEvent) {
		if (event.persisted) close(true);
	}

	function remember() {
		try {
			sessionStorage.setItem(PLACE_KEY, String((scrollY - scrollOf(0)) / SCROLL_PER_BOX));
		} catch {
			// Without storage the archive just starts at the newest box
		}
	}

	beforeNavigate(remember);

	// Every way back to the archive leads to the box where it was left. SvelteKit has scrolled to the top before this
	afterNavigate(() => {
		// Loaded again while a box was open, it is closed now. The router only starts after this
		setTimeout(() => {
			if (history.state?.['sveltekit:states']?.box !== undefined && opening < 0) replaceState('', { closed: true });
		});
		let place = 0;
		try {
			place = Math.max(0, Number(sessionStorage.getItem(PLACE_KEY)) || 0);
		} catch {
			// Blocked storage
		}
		window.scrollTo({ top: scrollOf(place), behavior: 'instant' });
		updateScroll(true);
	});

	onMount(() => {
		let destroyed = false;
		const darkMode = matchMedia('(prefers-color-scheme: dark)');
		const updateColors = () => stairs?.setDark(darkMode.matches);
		darkMode.addEventListener('change', updateColors);
		let first = true;
		const observer = new ResizeObserver(() => {
			stairs?.resize(stageEl.clientWidth, stageEl.clientHeight, canvasEl?.clientHeight, above());
			updateScroll(first);
			first = false;
		});

		async function start() {
			const { createStairs } = await import('$lib/archive/stairs');
			if (destroyed || !canvasEl) return;
			stairs = createStairs(canvasEl, boxes, { onLost, onFilled: land });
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
			opened = away = scanning = false;
			if (attempt >= ATTEMPTS) return fail();
			// A lost canvas can't be used again
			attempt++;
			await tick();
			start().catch(fail);
		}

		function fail() {
			failed = true;
			land();
		}

		start().catch(fail);

		return () => {
			destroyed = true;
			observer.disconnect();
			darkMode.removeEventListener('change', updateColors);
			stairs?.dispose();
		};
	});
</script>

<svelte:window onscroll={() => updateScroll()} onscrollend={onScrollEnd} onpagehide={remember} onpageshow={onPageShow} onkeydown={onKey} />

<div bind:this={spacerEl} class="spacer" data-archive style="height: calc(100lvh + var(--above) + {(entries.length - 1) * SCROLL_PER_BOX}px)">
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
			<div class="pills" transition:fade={{ duration: 250 }}>
				{#if scanning}
					<button class="back-pill back-to-archive" onclick={() => look(false)}>
						<span aria-hidden="true">←</span> back to box
					</button>
				{:else}
					<!-- Phones have their own way back, and a tap closes the box as well -->
					<button class="back-pill back-to-archive wide" onclick={leave}>
						<span aria-hidden="true">←</span> back to archive
					</button>
					{#if scan}
						<button class="back-pill back-to-archive wide" onclick={() => look(true)}>view 3d scan</button>
					{/if}
					{#if partner >= 0}
						<button class="back-pill back-to-archive wide" onclick={() => goTo(partner)}>
							go to {entries[partner].project.name.split(' ').pop()} <span aria-hidden="true">→</span>
						</button>
					{/if}
				{/if}
				{#if website}
					<a class="back-pill back-to-archive" href={website} target="_blank" rel="noopener">
						visit website <span aria-hidden="true">↗</span>
					</a>
				{/if}
			</div>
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
							onclick={() => (opened ? leave() : open(i))}
							onfocus={(event) => onFocus(event, i)}
							onblur={() => stairs?.hover(-1)}
						>
							{project.name}, coming soon
						</button>
						<p>{project.description} {'about' in project ? project.about : ''}</p>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
</div>

<style>
	/* The browser's bar on phones is see-through, the room goes on behind it */
	.spacer {
		--above: 0px;
		--behind: 0px;
		padding-bottom: calc(100lvh + var(--behind) - 100svh);
	}

	/* Safari shows the page above and below the visible part as well, and fills the rest with the color of the body */
	@media (pointer: coarse) {
		.spacer {
			--above: 90px;
			--behind: 90px;
		}
	}

	/* The archive opens where it was left, without a way there */
	:global(html:has([data-archive])) {
		scroll-behavior: auto;
	}

	:global(html:has([data-archive]), html:has([data-archive]) body) {
		background: #8e979d;
	}

	@media (prefers-color-scheme: dark) {
		:global(html:has([data-archive]), html:has([data-archive]) body) {
			background: #050608;
		}
	}

	.stage {
		position: sticky;
		top: 0;
		height: 100svh;
		view-transition-name: archive-hero;
	}

	canvas {
		position: absolute;
		top: calc(-1 * var(--above));
		display: block;
		width: 100%;
		height: calc(100lvh + var(--above) + var(--behind));
		opacity: 0;
		transition: opacity 0.4s;
	}

	canvas.ready {
		opacity: 1;
	}

	canvas.pointing {
		cursor: pointer;
	}

	.pills {
		position: fixed;
		bottom: max(2rem, env(safe-area-inset-bottom));
		left: 0;
		right: 0;
		z-index: 40;
		display: flex;
		flex-wrap: wrap-reverse;
		justify-content: center;
		gap: 0.75rem;
		pointer-events: none;
	}

	.pills > * {
		position: static;
		translate: none;
		pointer-events: auto;
	}

	/* As in filled-box.ts */
	@media (max-width: 719px) and (orientation: portrait) {
		.pills > .wide {
			display: none;
		}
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
