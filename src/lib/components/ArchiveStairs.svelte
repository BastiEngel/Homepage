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
	import type { Reading } from '$lib/archive/filled-box';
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
	// The coat turns around once when it is dragged this far, in pixels
	const DRAG_AROUND = 600;

	let spacerEl: HTMLDivElement;
	let stageEl: HTMLDivElement;
	let viewEl: HTMLDivElement;
	let scrollerEl: HTMLDivElement;
	let canvasEl = $state<HTMLCanvasElement>();
	let stairs: ReturnType<typeof createStairs> | undefined;
	let attempt = $state(1);
	let ready = $state(false);
	let failed = $state(false);
	let pointing = $state(false);
	// While a box is open or on its way
	let away = $state(false);
	// The sheet once it has stopped, sharper than the 3D view
	let reading = $state.raw<Reading>();
	let opening = -1;
	let runs = 0;
	let opened = false;
	let openedAt = 0;

	// The whole screen of a phone, with the parts behind the bars
	let screenHeight = $state<number>();

	function show(node: HTMLElement, canvas: HTMLCanvasElement) {
		node.append(canvas);
	}

	const href = (page: Project) => `${base}/projects/${page.id}`;

	const boxes = $derived(archiveBoxes(entries));

	let website = $state<string>();
	let projectPage = $state<string>();
	// Projects with a 3D scan that can hang above the box
	const SCANS = ['skinned', 'skinned-2'];
	let shown = $state(-1);
	let scanning = $state(false);
	// On the way from an open box to the page of its project
	let entering = false;
	const scan = $derived(SCANS.includes(entries[shown]?.project.id));
	// The other box of a project that has two, they are named 1/2 and 2/2
	const series = (name = '') => name.match(/^(.+) \d\/\d$/)?.[1];
	const partner = $derived.by(() => {
		const name = series(entries[shown]?.project.name);
		return name ? entries.findIndex(({ project }, i) => i !== shown && series(project.name) === name) : -1;
	});

	// Phones also show what is above the visible part, there has to be some of the page for that
	const above = () => viewEl.offsetTop;
	// Phones and tablets scroll something invisible over the 3D view and the page stands still
	const isStill = () => scrollerEl.clientHeight > 0;
	const scrolled = () => (isStill() ? scrollerEl.scrollTop : scrollY);

	function scrollToBox(index: number) {
		if (isStill()) scrollerEl.scrollTop = index * SCROLL_PER_BOX;
		window.scrollTo({ top: isStill() ? above() : index * SCROLL_PER_BOX, behavior: 'instant' });
	}

	function updateScroll(jump = false) {
		if (opening >= 0 && !entries[opening].page && !entering && Math.abs(scrolled() - openedAt) > SCROLL_TO_CLOSE) {
			close();
			// Going back would also jump back to where the box was opened
			replaceState('', { closed: true });
		}
		const distance = (entries.length - 1) * SCROLL_PER_BOX;
		stairs?.scrollTo(distance > 0 ? Math.min(1, Math.max(0, scrolled() / distance)) : 0, jump);
	}

	// A tap on the status bar still moves the page
	function onScrollEnd() {
		if (isStill() && Math.abs(scrollY - above()) > 1) window.scrollTo({ top: above(), behavior: 'instant' });
	}

	async function open(index: number) {
		if (opening >= 0) return;
		const { project, page } = entries[index];
		opening = shown = index;
		away = true;
		website = 'website' in project ? project.website : undefined;
		projectPage = 'page' in project ? project.page : undefined;
		const run = ++runs;
		openedAt = scrolled();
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
		opened = away = scanning = entering = false;
		dragged = undefined;
		stairs?.close(jump);
	}

	function leave() {
		close();
		if (route.state.box !== undefined) history.back();
	}

	// Into the picture of an open box, like the other projects that do it right away
	async function enter(event: MouseEvent) {
		if (event.metaKey || event.ctrlKey || event.shiftKey || !stairs || !projectPage) return;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		event.preventDefault();
		if (entering) return;
		const id = projectPage;
		const run = runs;
		entering = true;
		away = false;
		const video = await stairs.enter();
		if (run !== runs) return;
		if (video) handOver(id, video);
		location.assign(`${base}/projects/${id}`);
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

	let dragged = $state<{ x: number; time: number }>();

	function onPointerDown(event: PointerEvent) {
		if (!scanning || !event.isPrimary) return;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		dragged = { x: event.clientX, time: event.timeStamp };
	}

	function drop() {
		if (dragged) stairs?.drop();
		dragged = undefined;
	}

	// The camera moves over while this box closes
	function goTo(index: number) {
		close();
		scrollToBox(index);
		open(index);
	}

	function onLinkClick(event: MouseEvent, index: number) {
		if (event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		open(index);
	}

	function onPointerMove(event: PointerEvent) {
		if (dragged && event.isPrimary) {
			const { x, time } = dragged;
			dragged = { x: event.clientX, time: event.timeStamp };
			stairs?.drag(((event.clientX - x) / DRAG_AROUND) * Math.PI * 2, (event.timeStamp - time) / 1000);
			return;
		}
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
		// Only the button leads back from the scan, so that it can be turned
		if (scanning || entering) return;
		if (opened) return leave();
		const index = stairs?.pick(event.clientX, event.clientY) ?? -1;
		if (index >= 0) open(index);
	}

	function onKey({ key }: KeyboardEvent) {
		if (key !== 'Escape' || opening < 0 || entering) return;
		if (scanning) look(false);
		else leave();
	}

	function onFocus(event: FocusEvent, index: number) {
		if (!(event.target as HTMLElement).matches(':focus-visible')) return;
		scrollToBox(index);
		stairs?.hover(index);
	}

	// The browser's back button can bring this page back as it was left
	function onPageShow(event: PageTransitionEvent) {
		if (event.persisted) close(true);
	}

	function remember() {
		try {
			sessionStorage.setItem(PLACE_KEY, String(scrolled() / SCROLL_PER_BOX));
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
		scrollToBox(place);
		updateScroll(true);
	});

	onMount(() => {
		let destroyed = false;
		const darkMode = matchMedia('(prefers-color-scheme: dark)');
		const updateColors = () => stairs?.setDark(darkMode.matches);
		darkMode.addEventListener('change', updateColors);
		let first = true;
		// The bars of a phone's browser come and go while scrolling, some apps resize the page for that. The 3D view keeps its size then
		const isTouch = matchMedia('(pointer: coarse)').matches;
		const shown = { width: 0, height: 0 };
		const observer = new ResizeObserver(() => {
			const { clientWidth: width, clientHeight: height } = viewEl;
			if (isTouch && !first && width === shown.width) return;
			if (width !== shown.width) Object.assign(shown, { width, height });
			if (isTouch) {
				const isPortrait = innerHeight > innerWidth;
				screenHeight = Math.max(innerHeight, isPortrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height));
				spacerEl.style.setProperty('--screen', `${screenHeight}px`);
			} else shown.height = height;
			onScrollEnd();
			stairs?.resize(width, shown.height, stageEl.clientHeight, above());
			updateScroll(first);
			first = false;
		});

		async function start() {
			const { createStairs } = await import('$lib/archive/stairs');
			if (destroyed || !canvasEl) return;
			stairs = createStairs(canvasEl, boxes, { onLost, onFilled: land, onRead: (sheet) => (reading = sheet) });
			updateColors();
			first = true;
			observer.disconnect();
			observer.observe(viewEl);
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
			opened = away = scanning = entering = false;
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

		// The room also goes on behind the line at the bottom of the screen
		const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
		const content = viewport?.content;
		if (viewport) viewport.content += ', viewport-fit=cover';

		return () => {
			destroyed = true;
			if (viewport && content) viewport.content = content;
			observer.disconnect();
			darkMode.removeEventListener('change', updateColors);
			stairs?.dispose();
		};
	});
</script>

<svelte:window onscroll={() => updateScroll()} onscrollend={onScrollEnd} onpagehide={remember} onpageshow={onPageShow} onkeydown={onKey} />

<div bind:this={spacerEl} class="spacer" data-archive style:--way="{(entries.length - 1) * SCROLL_PER_BOX}px" style:--screen={screenHeight && `${screenHeight}px`}>
	<div bind:this={stageEl} class="stage" data-ready={ready || failed || undefined}>
		{#key attempt}
			<canvas
				bind:this={canvasEl}
				class:ready
				class:pointing
				class:scanning
				class:dragged
				aria-hidden="true"
				onpointerdown={onPointerDown}
				onpointermove={onPointerMove}
				onpointerup={drop}
				onpointercancel={drop}
				onpointerleave={onPointerLeave}
				onclick={onClick}
			></canvas>
		{/key}
		<!-- Browsers put a plain color behind their bars if the 3D view was fixed or sticky, so the page stays where it is on phones -->
		<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
		<div bind:this={scrollerEl} class="scroller" class:failed class:scanning aria-hidden="true" onscroll={() => updateScroll()} onclick={onClick} onpointerdown={onPointerDown} onpointermove={(event) => dragged && onPointerMove(event)} onpointerup={drop} onpointercancel={drop}>
			<div></div>
		</div>
		<!-- The part that is always in sight -->
		<div bind:this={viewEl} class="view">
			{#if reading}
				<div
					class="sheet"
					aria-hidden="true"
					style="left: {reading.left}px; top: {reading.top}px; width: {reading.width}px"
					use:show={reading.canvas}
				></div>
			{/if}
		</div>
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
				{#if projectPage && !scanning}
					<a class="back-pill back-to-archive" href="{base}/projects/{projectPage}" data-sveltekit-reload onclick={enter}>go to project website</a>
				{/if}
				{#if website}
					<a class="back-pill back-to-archive" href={website} target="_blank" rel="noopener">
						{projectPage ? new URL(website).hostname : 'visit website'} <span aria-hidden="true">↗</span>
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
							{project.name}{'page' in project && project.page ? '' : ', coming soon'}
						</button>
						<p>{project.description} {'about' in project ? project.about : ''}</p>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
</div>

<style>
	.spacer {
		--above: 0px;
		height: calc(100lvh + var(--way));
	}

	.scroller {
		display: none;
	}

	/* The archive opens where it was left, without a way there */
	:global(html:has([data-archive])) {
		scroll-behavior: auto;
		overscroll-behavior-y: none;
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

	/* The bars of phones are see-through and the room goes on behind them. Safari cuts off everything fixed and sticky there */
	@media (pointer: coarse) {
		.spacer {
			--above: 90px;
			height: calc(var(--above) * 2 + var(--screen, 100lvh));
		}

		.stage {
			position: relative;
			height: 100%;
		}

		.scroller:not(.failed) {
			display: block;
			position: absolute;
			inset: 0;
			overflow-y: scroll;
			overscroll-behavior: contain;
			scrollbar-width: none;
		}

		.scroller > div {
			height: calc(100% + var(--way));
		}

		.pills {
			touch-action: none;
		}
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

	canvas.scanning {
		cursor: grab;
	}

	canvas.dragged {
		cursor: grabbing;
	}

	/* A finger turns the coat and doesn't scroll */
	.scroller.scanning {
		touch-action: none;
	}

	.view {
		position: absolute;
		top: var(--above);
		width: 100%;
		height: 100svh;
		pointer-events: none;
	}

	.sheet {
		position: absolute;
		animation: sharpen 0.25s both;
	}

	.sheet > :global(canvas) {
		display: block;
		width: 100%;
	}

	@keyframes sharpen {
		from {
			opacity: 0;
		}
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
		.pills {
			bottom: max(0.75rem, env(safe-area-inset-bottom));
		}

		.pills > .wide {
			display: none;
		}
	}

	.fallback {
		position: absolute;
		inset: calc(var(--above) + 7rem) 1.5rem 1.5rem;
		overflow-y: auto;
		font-size: 1.5rem;
		line-height: 2;
	}

	.fallback a {
		text-decoration: underline;
	}
</style>
