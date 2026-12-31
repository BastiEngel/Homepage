<script lang="ts">
	import { archive, projects, site } from '$lib/content';
	import { page } from '$app/state';
	import { base } from '$app/paths';
	import { goto } from '$app/navigation';
	import NavKeytags from './NavKeytags.svelte';

	let scrolled = $state(false);
	let menuOpen = $state(false);
	let projectsOpen = $state(false);
	let closingProjects = $state(false);
	let mobileProjectsOpen = $state(false);
	let logoFlat = $state(false);

	const isHomepage = $derived(page.url.pathname === `${base}/` || page.url.pathname === base);
	const isArchive = $derived(page.url.pathname === `${base}/archive`);

	$effect(() => {
		page.url.pathname;
		projectsOpen = false;
		menuOpen = false;
	});
	// The archive goes on up to the edge of the screen
	const showBg = $derived(scrolled && !isArchive);

	const navProjects = [...projects, archive];

	const navItems = navProjects.map((project) => ({
		project,
		href: project.id === 'archive' ? `${base}/archive` : `${base}/projects/${project.id}`
	}));

	let keytags: ReturnType<typeof NavKeytags> | undefined = $state();
	let keytagsReady = $state(false);
	let bundleSwayEl: HTMLElement | undefined = $state();
	let keyringDropEl: HTMLElement | undefined = $state();
	let masterAngle = 0;
	let bundleT0 = 0;
	let rafId = 0;
	let lastFrame = 0;

	// Swing-in spring state — large initial angle that decays to 0.
	// Every frame of this swing is recorded into introRecording; closing the
	// dropdown just plays that recording back in reverse (see rafLoop below),
	// so the close is the literal time-reversal of the open.
	let introAngle = 0;
	let introVel = 0;
	let introRecording: number[] = [];
	let replayIdx = -1;

	function rafLoop(now: number) {
		if (now - lastFrame < 33) { rafId = requestAnimationFrame(rafLoop); return; }
		const seconds = Math.min((now - lastFrame) / 1000, 0.05);
		lastFrame = now;

		if (!bundleT0) bundleT0 = now;
		const bt = (now - bundleT0) / 1000;

		let masterVel = 0;

		if (closingProjects) {
			// Play the recorded intro swing backwards, frame for frame.
			if (replayIdx >= 0) {
				const prevMaster = masterAngle;
				masterAngle = introRecording[replayIdx];
				masterVel = masterAngle - prevMaster;
				if (bundleSwayEl) bundleSwayEl.style.transform = `rotate(${masterAngle.toFixed(3)}deg)`;
				// Fade out over the last few frames, once it's swung back out of the way
				const fadeFrames = 8;
				if (keyringDropEl) keyringDropEl.style.opacity = replayIdx < fadeFrames ? String(Math.max(0, replayIdx / fadeFrames)) : '1';
				replayIdx--;
			} else {
				projectsOpen = false;
				closingProjects = false;
				return; // don't schedule another frame — the effect cleanup below handles it
			}
		} else {
			// Spring decays from the large starting angle toward 0
			const iF = (0 - introAngle) * 0.07;
			introVel = (introVel + iF) * 0.87;
			introAngle += introVel;
			const settled = Math.abs(introAngle) < 0.05 && Math.abs(introVel) < 0.05;
			if (settled) introAngle = 0;

			// Gentle idle sway (sine), blends in as intro settles
			const sineIdle = 8 * Math.sin(bt * 0.65);

			const prevMaster = masterAngle;
			masterAngle = introAngle + sineIdle;
			masterVel = masterAngle - prevMaster;
			if (bundleSwayEl) bundleSwayEl.style.transform = `rotate(${masterAngle.toFixed(3)}deg)`;

			// Only record the active swing-in, not the idle sway that follows
			if (!settled || introRecording.length === 0) introRecording.push(masterAngle);
		}

		keytags?.update(seconds, masterVel);
		rafId = requestAnimationFrame(rafLoop);
	}

	// The keytags are loaded anew each time, the swing waits for them
	$effect(() => {
		if (projectsOpen) return;
		keytagsReady = false;
		closingProjects = false;
		introRecording = [];
	});

	$effect(() => {
		if (projectsOpen && keytagsReady) {
			bundleT0 = 0;
			introAngle = -70;
			introVel = 0;
			masterAngle = -70;
			introRecording = [];
			replayIdx = -1;
			closingProjects = false;
			rafId = requestAnimationFrame(rafLoop);
			return () => cancelAnimationFrame(rafId);
		}
	});
	// ─────────────────────────────────────────────────────────────────────────

	$effect(() => {
		function onScroll() { scrolled = window.scrollY > 50; }
		window.addEventListener('scroll', onScroll, { passive: true });
		return () => window.removeEventListener('scroll', onScroll);
	});

	$effect(() => {
		if (!projectsOpen) return;
		function onClickOutside(e: MouseEvent) {
			if (!(e.target as Element).closest('.projects-dropdown-wrapper')) requestCloseProjects();
		}
		window.addEventListener('click', onClickOutside);
		return () => window.removeEventListener('click', onClickOutside);
	});

	// Close the keyring dropdown shortly after the page is scrolled
	$effect(() => {
		if (!projectsOpen) return;
		let scrollDebounce = 0;
		function onScroll() {
			clearTimeout(scrollDebounce);
			scrollDebounce = window.setTimeout(requestCloseProjects, 150);
		}
		window.addEventListener('scroll', onScroll, { passive: true });
		return () => { window.removeEventListener('scroll', onScroll); clearTimeout(scrollDebounce); };
	});

	// Close by playing the recorded intro swing back in reverse (see rafLoop).
	function requestCloseProjects() {
		if (!projectsOpen || closingProjects) return;
		if (introRecording.length === 0) { projectsOpen = false; return; }
		closingProjects = true;
		if (keyringDropEl) keyringDropEl.style.opacity = '1';
		replayIdx = introRecording.length - 1;
	}

	function scrollTo(id: string) { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }
	function navigate(id: string) {
		menuOpen = false; projectsOpen = false; mobileProjectsOpen = false;
		if (isHomepage) scrollTo(id);
		else window.location.href = `${base}/#${id}`;
	}

	function flattenLogo(e: MouseEvent) {
		e.preventDefault();
		logoFlat = true;
		setTimeout(() => (logoFlat = false), 180);
		setTimeout(() => {
			if (isHomepage) window.scrollTo({ top: 0, behavior: 'smooth' });
			else goto(`${base}/`);
		}, 180);
	}
</script>

<nav
	class="nav-bar fixed top-0 left-0 right-0 z-50 flex h-16 items-center justify-between px-6 transition-all duration-300"
	class:scrolled={showBg}
	class:on-archive={isArchive}
>
	<a
		href="{base}/"
		class="nav-brand text-text text-2xl no-underline"
		class:with-sub={isArchive}
		onclick={flattenLogo}
	>
		<svg class="nav-logo" viewBox="-1 -1 38.97 38.97" xmlns="http://www.w3.org/2000/svg">
			<g class="nav-logo-art">
				<circle class="logo-circle" cx="18.48" cy="18.48" r="17.98" />
				<line class="logo-dot" x1="14.02" y1="18.49" x2="15.82" y2="18.49" />
				<path
					class="logo-bump logo-bump-upper"
					style={logoFlat ? 'opacity: 0;' : ''}
					d="M24.04,9.71h.14c2.42,0,4.39,1.97,4.39,4.39v4.25h-8.92v-4.25c0-2.42,1.97-4.39,4.39-4.39Z"
					transform="translate(38.13 -10.09) rotate(90)"
				/>
				<path
					class="logo-bump logo-bump-flat"
					style={logoFlat ? '' : 'opacity: 0;'}
					d="M24.04,18.35h.14c2.42,0,4.39,0,4.39,0v0h-8.92v0c0,0,1.97,0,4.39,0Z"
					transform="translate(38.13 -10.09) rotate(90)"
				/>
				<path
					class="logo-bump"
					d="M24.04,18.63h.14c2.42,0,4.39,1.97,4.39,4.39v4.25h-8.92v-4.25c0-2.42,1.97-4.39,4.39-4.39Z"
					transform="translate(47.05 -1.17) rotate(90)"
				/>
				<path class="logo-c" d="M15.87,9.57c-4.64,0-8.45,4.02-8.45,8.91s3.82,8.91,8.45,8.91" />
			</g>
		</svg>
		{site.name}
		{#if isArchive}
			<span class="nav-brand-sub">archive</span>
		{/if}
	</a>

	<div class="desktop-links">
		<div class="projects-dropdown-wrapper">
			<button onclick={() => isHomepage ? window.scrollTo({ top: 0, behavior: 'smooth' }) : (projectsOpen ? requestCloseProjects() : (projectsOpen = true))} class="nav-link projects-btn" class:active={projectsOpen && !isHomepage}>
				projects
				{#if !isHomepage}
				<svg class="chevron" class:rotated={projectsOpen} width="12" height="12" viewBox="0 0 12 12" fill="none">
					<path d="M2 4l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
				{/if}
			</button>

			{#if projectsOpen}
				<div class="keyring-drop" class:closing={closingProjects} bind:this={keyringDropEl}>
					<div class="bundle-sway" bind:this={bundleSwayEl}>
						<NavKeytags
							bind:this={keytags}
							items={navItems}
							onready={() => (keytagsReady = true)}
							onselect={() => (projectsOpen = false)}
						/>
					</div>
				</div>
			{/if}
		</div>

		<button onclick={() => navigate('about')} class="nav-link">about</button>
		<button onclick={() => navigate('contact')} class="nav-link">contact</button>
	</div>

	<button class="hamburger" class:open={menuOpen} onclick={() => (menuOpen = !menuOpen)} aria-label="Menu">
		<span></span><span></span><span></span>
	</button>
</nav>

{#if menuOpen}
	<div class="mobile-menu" class:scrolled>
		<button onclick={() => (mobileProjectsOpen = !mobileProjectsOpen)} class="mobile-link mobile-projects-btn">
			projects
			<svg class="mobile-chevron" class:rotated={mobileProjectsOpen} width="12" height="12" viewBox="0 0 12 12" fill="none">
				<path d="M2 4l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
			</svg>
		</button>
		{#if mobileProjectsOpen}
			<div class="mobile-sub-items">
				{#each navProjects as project}
					<button onclick={() => navigate(project.id)} class="mobile-sub-link">{project.name}</button>
				{/each}
			</div>
		{/if}
		<button onclick={() => navigate('about')} class="mobile-link">about</button>
		<button onclick={() => navigate('contact')} class="mobile-link">contact</button>
	</div>
{/if}

<style>
	.nav-brand {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.nav-brand-sub {
		color: var(--color-text-muted);
	}

	.nav-brand-sub::before {
		content: '/';
		margin-right: 12px;
		opacity: 0.4;
	}

	/* Name and page title share one line with the menu button on phones */
	@media (max-width: 767px) {
		.nav-brand.with-sub {
			gap: 8px;
			font-size: clamp(14px, 6.6vw - 5.5px, 1.5rem);
			white-space: nowrap;
		}

		.with-sub .nav-logo { flex-shrink: 0; }
		.with-sub .nav-brand-sub::before { margin-right: 8px; }
	}

	/* Same on tablets, where the full link list is already showing */
	@media (min-width: 768px) and (max-width: 899px) {
		.nav-brand.with-sub {
			gap: 8px;
			font-size: 22px;
			white-space: nowrap;
		}

		.nav-brand.with-sub ~ .desktop-links .nav-link { font-size: 22px; }

		.with-sub .nav-logo { flex-shrink: 0; }
		.with-sub .nav-brand-sub::before { margin-right: 8px; }
	}

	.nav-logo {
		width: 36px;
		height: 36px;
		margin-left: -6px;
		margin-top: 4px;
		overflow: visible;
	}

	.nav-logo-art {
		transition: transform 0.4s ease;
		transform-box: view-box;
		transform-origin: 18.48px 18.48px;
	}

	.nav-brand:hover .nav-logo-art {
		transform: rotate(-90deg);
	}

	.logo-circle,
	.logo-c {
		fill: none;
		stroke: currentColor;
		stroke-width: 2px;
	}

	.logo-circle {
		stroke-miterlimit: 10;
	}

	.logo-dot {
		stroke: currentColor;
		stroke-width: 2px;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.logo-bump {
		fill: none;
		stroke: currentColor;
		stroke-width: 2px;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.logo-bump-upper,
	.logo-bump-flat {
		transition: opacity 0.15s ease;
	}

	.scrolled {
		background-color: color-mix(in srgb, var(--color-bg) 80%, transparent);
		backdrop-filter: blur(12px);
		-webkit-backdrop-filter: blur(12px);
	}

	/* Safari puts a plain color behind the status bar if the navigation begins at the upper edge. The page behind it stays where it is */
	@media (pointer: coarse) {
		.nav-bar.on-archive { inset: calc(10px + env(safe-area-inset-top)) env(safe-area-inset-right) auto env(safe-area-inset-left); height: 44px; touch-action: none; }
	}

	@media (min-width: 768px) {
		.nav-bar { padding-left: 3rem; padding-right: 3rem; }
	}

	.desktop-links { display: none; align-items: center; gap: 1.5rem; }
	@media (min-width: 768px) {
		.desktop-links { display: flex; }
		.hamburger { display: none !important; }
		.mobile-menu { display: none !important; }
	}

	.nav-link {
		color: var(--color-text);
		font-size: 1.375rem;
		font-weight: 400;
		background: none;
		border: none;
		cursor: pointer;
		padding: 0;
		transition: opacity 0.2s;
	}
	.nav-link:hover { opacity: 0.6; }

	.projects-dropdown-wrapper { position: relative; }
	.projects-btn { display: flex; align-items: center; gap: 5px; }
	.projects-btn.active { opacity: 0.6; }
	.chevron { transition: transform 0.2s ease; flex-shrink: 0; position: relative; top: 4px; }
	.chevron.rotated { transform: rotate(180deg); }

	/* ── Keyring dropdown ─────────────────────────────── */
	.bundle-sway {
		transform-origin: 0px -55px;
		will-change: transform;
	}

	.keyring-drop {
		position: absolute;
		top: calc(100% - 8px);
		left: 50%;
		z-index: 60;
		width: 0;
		height: 0;
		overflow: visible;
	}

	/* The swing itself is the recorded intro played back in reverse (see
	   rafLoop/requestCloseProjects) — opacity is driven frame-by-frame
	   from JS as it fades out over the last few frames of that replay. */
	.keyring-drop.closing {
		pointer-events: none;
	}

	/* ── Hamburger ───────────────────────────────────── */
	.hamburger {
		display: flex; flex-direction: column; justify-content: center;
		gap: 5px; width: 28px; height: 28px;
		background: none; border: none; cursor: pointer; padding: 0;
	}
	.hamburger span {
		display: block; width: 100%; height: 2px;
		background: var(--color-text); border-radius: 1px;
		transition: transform 0.3s, opacity 0.3s;
	}
	.hamburger.open span:nth-child(1) { transform: translateY(7px) rotate(45deg); }
	.hamburger.open span:nth-child(2) { opacity: 0; }
	.hamburger.open span:nth-child(3) { transform: translateY(-7px) rotate(-45deg); }

	/* ── Mobile ──────────────────────────────────────── */
	.mobile-menu {
		position: fixed; top: 64px; left: 0; right: 0; z-index: 49;
		display: flex; flex-direction: column; padding: 16px 24px;
		background-color: color-mix(in srgb, var(--color-bg) 92%, transparent);
		backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
	}
	.mobile-link {
		color: var(--color-text); font-size: 1.25rem; font-weight: 400;
		background: none; border: none; cursor: pointer;
		padding: 12px 0; text-align: left; transition: opacity 0.2s;
	}
	.mobile-link:hover { opacity: 0.6; }
	.mobile-projects-btn { display: flex; align-items: center; gap: 6px; }
	.mobile-chevron { transition: transform 0.2s ease; flex-shrink: 0; }
	.mobile-chevron.rotated { transform: rotate(180deg); }
	.mobile-sub-items { display: flex; flex-direction: column; padding-left: 16px; padding-bottom: 4px; }
	.mobile-sub-link {
		color: var(--color-text); font-size: 1rem; font-weight: 400;
		background: none; border: none; cursor: pointer;
		padding: 8px 0; text-align: left; opacity: 0.75; transition: opacity 0.2s;
	}
	.mobile-sub-link:hover { opacity: 1; }
</style>
