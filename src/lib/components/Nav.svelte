<script lang="ts">
	import { archive, projects, site } from '$lib/content';
	import { page } from '$app/state';
	import { base } from '$app/paths';
	import { goto } from '$app/navigation';

	let scrolled = $state(false);
	let menuOpen = $state(false);
	let projectsOpen = $state(false);
	let closingProjects = $state(false);
	let mobileProjectsOpen = $state(false);
	let hoveredIdx = $state(-1);
	let logoFlat = $state(false);

	const isHomepage = $derived(page.url.pathname === `${base}/` || page.url.pathname === base);
	const isArchive = $derived(page.url.pathname === `${base}/archive`);

	$effect(() => {
		page.url.pathname;
		projectsOpen = false;
		menuOpen = false;
	});
	const showBg = $derived(scrolled);

	const SPLITS: Record<number, number[]> = {
		1: [60, 56, 24.5, 0, 0, 0, 0], 2: [57, 53, 24.5, 4, 0, 0, 0], 7: [57, 53, 24.5, 0, 0, 0, 0],
		3: [54, 50, 24.5, 4, 0, 0, 0], 4: [54, 50, 24.5, 4, 0, 0, 0], 5: [57, 53, 24, 0, 0, 0, 0],  6: [57, 53, 24.5, 0, 0, 0, 0],
	};

	// Per-variant label-window rect: [top%, left%, width%, height%] — the
	// minimum-area ROTATED rectangle fit to each Keytag_XX.webp's transparent
	// cutout (same source images as GarlandTag.svelte), since several
	// variants are photographed at a slight tilt, so the window isn't
	// axis-aligned. This is the AABB of that rotated rect.
	const WINDOW_RECTS: Record<number, [number, number, number, number]> = {
		1: [35.69, 39.52, 17.79, 40.21],
		2: [35.46, 43.02, 14.25, 41.83],
		3: [35.89, 39.94, 19.19, 42.76],
		4: [35.80, 40.09, 18.84, 41.83],
		5: [35.72, 41.90, 15.43, 40.95],
		6: [35.80, 42.14, 16.05, 41.10],
		7: [36.28, 42.14, 14.98, 39.99]
	};
	// Corners (TL, TR, BR, BL) as % within that AABB — plain rect for the
	// mostly-untilted variants, an actual quadrilateral for 1 and 5 which are
	// visibly rotated/skewed in the source photo.
	const WINDOW_CLIPS: Record<number, string> = {
		1: '14.4% 0%, 100% 2.7%, 84.3% 100%, 0% 92.7%',
		2: '0% 0.6%, 100% 0%, 100% 100%, 0% 97.0%',
		3: '0% 0%, 100% 0%, 100% 98.9%, 1.3% 100%',
		4: '0% 0%, 100% 0%, 100% 100%, 0% 100%',
		5: '0% 0.2%, 98.6% 0%, 100% 98.6%, 1.4% 100%',
		6: '0% 0%, 100% 0%, 100% 98.2%, 0% 100%',
		7: '0% 0%, 100% 0%, 100% 95.9%, 0% 100%'
	};
	// Rotate only the text glyphs (not the paper/clip shape) to match the
	// window's slight photographed tilt.
	const TEXT_ROTATE: Record<number, number> = { 1: 2 };

	const navProjects = [...projects, archive];

	const tagData = navProjects.map((project, i) => {
		const n = navProjects.length;
		const spread = 100;
		const fanRot = spread / 2 - (spread / (n - 1)) * i;
		const variant = (i % 7) + 1;
		const pad = String(variant).padStart(2, '0');
		const s = SPLITS[variant] ?? [60, 56, 24.5, 0, 0, 0, 0];
		const [splitBack, splitFront, splitH, , labelRot, labelShiftY, labelShiftX] = s;
		const clipBack = `polygon(0 0, ${splitBack}% 0, ${splitBack}% ${splitH}%, 0 26%)`;
		const clipFront = `polygon(${splitFront}% 0, 100% 0, 100% 100%, 0 100%, 0 26%, ${splitFront}% ${splitH}%)`;
		const labelTransform = (labelRot || labelShiftY || labelShiftX)
			? `transform: rotate(${labelRot}deg) translate(${labelShiftX}px, ${labelShiftY}px);`
			: '';
		const [winTop, winLeft, winWidth, winHeight] = WINDOW_RECTS[variant] ?? WINDOW_RECTS[1];
		const winClip = WINDOW_CLIPS[variant] ?? WINDOW_CLIPS[1];
		const windowStyle = `top: ${winTop}%; left: ${winLeft}%; width: ${winWidth}%; height: ${winHeight}%; clip-path: polygon(${winClip}); ${labelTransform}`;
		const shadowRectStyle = `top: ${winTop}%; left: ${winLeft}%; width: ${winWidth}%; height: ${winHeight}%;`;
		const shadowViewBox = `0 0 ${winWidth} ${winHeight}`;
		const winPts = winClip
			.split(',')
			.map((p) => p.trim().replace(/%/g, '').split(' ').map(Number))
			.map(([x, y]) => [(x / 100) * winWidth, (y / 100) * winHeight]);
		const [cTL, cTR, cBR, cBL] = winPts;
		const shadowTopPath = `M${cTR[0]},${cTR[1]} L${cTL[0]},${cTL[1]}`;
		const shadowLeftPath = `M${cTL[0]},${cTL[1]} L${cBL[0]},${cBL[1]}`;
		const shadowWeakPath = `M${cBL[0]},${cBL[1]} L${cBR[0]},${cBR[1]}`;
		const textRotateStyle = TEXT_ROTATE[variant] ? `transform: rotate(${TEXT_ROTATE[variant]}deg);` : '';
		const dropDelay = `${(i * 0.02).toFixed(3)}s`;
		const zFront = 8 + i;
		const href = project.id === 'archive' ? `${base}/archive` : `${base}/projects/${project.id}`;
		return { project, fanRot, pad, clipBack, clipFront, labelTransform, windowStyle, shadowRectStyle, shadowViewBox, shadowTopPath, shadowLeftPath, shadowWeakPath, textRotateStyle, dropDelay, zFront, href };
	});

	// ── RAF physics (same as GarlandTag) ─────────────────────────────────────
	const backSwayEls: (HTMLElement | undefined)[] = [];
	const frontSwayEls: (HTMLElement | undefined)[] = [];
	const keyImgEls: (HTMLImageElement | undefined)[] = [];
	const sheenEls: (HTMLElement | undefined)[] = [];
	const pendulumEls: (HTMLAnchorElement | undefined)[] = [];

	const physics = tagData.map((_, i) => ({
		angle: 0, velocity: 0, target: 0, swayBlend: 1, t0: 0,
		swayDur: 2.5 + i * 0.3,
		noiseAmp: 0.4 + Math.random() * 0.6,
		noiseFreq: 0.7 + Math.random() * 0.5,
		noisePhase: Math.random() * Math.PI * 2,
	}));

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

		for (let i = 0; i < tagData.length; i++) {
			const p = physics[i];
			if (!p.t0) p.t0 = now;
			const t = (now - p.t0) / 1000;
			const sp  = (2 * Math.PI) / p.swayDur;
			const ksp = (2 * Math.PI) / (p.swayDur * 1.3);

			p.swayBlend += ((hoveredIdx === i ? 0 : 1) - p.swayBlend) * 0.04;
			const swayA    = Math.sin(t * sp  + i * 0.8) * 4 * p.swayBlend;
			const keySwayA = Math.sin(t * ksp + 1.2 + i * 0.5) * 12 * p.swayBlend;

			if (hoveredIdx !== i) {
				const noise = p.noiseAmp * Math.sin(bt * p.noiseFreq + p.noisePhase);
				// During intro/outro swing: tags hang neutral — bundle rotates as one unit
				// Otherwise: gentle lag + noise
				const introActive = closingProjects ? replayIdx >= 0 : Math.abs(introAngle) > 1;
				p.target = introActive ? 0 : (masterVel * 12 + noise);
			}

			p.velocity = (p.velocity + (p.target - p.angle) * 0.06) * 0.90;
			p.angle   += p.velocity;
			const pushA = p.angle;
			const totalA = (swayA + pushA).toFixed(3);

			if (backSwayEls[i])  backSwayEls[i]!.style.transform  = `rotate(${totalA}deg)`;
			if (frontSwayEls[i]) frontSwayEls[i]!.style.transform = `rotate(${totalA}deg)`;
			if (keyImgEls[i])    keyImgEls[i]!.style.transform    = `rotate(${(keySwayA - pushA * 0.7).toFixed(3)}deg)`;
			if (sheenEls[i])     sheenEls[i]!.style.backgroundPosition = `${(50 + (swayA + pushA) * 3).toFixed(1)}% 0`;
		}
		rafId = requestAnimationFrame(rafLoop);
	}

	$effect(() => {
		if (projectsOpen) {
			bundleT0 = 0;
			introAngle = -70;
			introVel = 0;
			masterAngle = -70;
			introRecording = [];
			replayIdx = -1;
			closingProjects = false;
			physics.forEach(p => { p.angle = 0; p.velocity = 0; p.target = 0; p.swayBlend = 1; p.t0 = 0; });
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

	const tagRects: (DOMRect | undefined)[] = [];

	function handleMouseEnter(i: number) {
		hoveredIdx = i;
		tagRects[i] = pendulumEls[i]?.getBoundingClientRect();
	}
	function handleMouseMove(e: MouseEvent, i: number) {
		const rect = tagRects[i];
		if (!rect) return;
		const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
		physics[i].target = dx * 22;
	}
	function handleMouseLeave(i: number) {
		hoveredIdx = -1;
		physics[i].velocity *= 1.5;
		physics[i].target = 0;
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

					<!-- PASS 1: back ring halves (behind keyring, z-index auto) -->
					{#each tagData as td, i}
						<div class="fan-arm" style="transform: rotate({td.fanRot.toFixed(2)}deg);">
							<div class="drop-anim" style="--drop-delay: {td.dropDelay};">
								<div class="sway-arm" bind:this={backSwayEls[i]}>
									<div class="tag-scaled">
										<div class="tag-shell">
											<img src="{base}/images/keytags/Keytag_{td.pad}.webp" alt="" class="tag-img ring-back" style="clip-path: {td.clipBack};" draggable="false"/>
										</div>
									</div>
								</div>
							</div>
						</div>
					{/each}

					<!-- Shared keyring (z-index 5) -->
					<div class="nav-keyring">
						<img src="{base}/images/Schluesselring_dropdown.webp" alt="" class="keyring-img" draggable="false"/>
					</div>

					<!-- PASS 2: front ring + body (above keyring) -->
					{#each tagData as td, i}
						<div class="fan-arm fan-front" style="transform: rotate({td.fanRot.toFixed(2)}deg); z-index: {hoveredIdx === i ? 30 : td.zFront};">
							<div class="drop-anim" style="--drop-delay: {td.dropDelay};">
								<div class="sway-arm" bind:this={frontSwayEls[i]}>
									<div class="tag-scaled">
										<a
											href={td.href}
											class="tag-btn"
											data-sveltekit-reload
											bind:this={pendulumEls[i]}
											onmouseenter={() => handleMouseEnter(i)}
											onmousemove={(e) => handleMouseMove(e, i)}
											onmouseleave={() => handleMouseLeave(i)}
											onclick={() => { projectsOpen = false; }}
										>
											<img bind:this={keyImgEls[i]} src="{base}/images/key-01.webp" alt="" class="dangling-key" draggable="false"/>
											<img src="{base}/images/keytags/Keytag_{td.pad}.webp" alt="" class="tag-img ring-front" style="clip-path: {td.clipFront};" draggable="false"/>
											<div class="tag-cover tag-cover-text" style={td.windowStyle}>
												<div class="tag-text-inner" style={td.textRotateStyle}>
													{#if td.project.emoji}
												<img class="tag-emoji" src="{base}{td.project.emoji}" alt="" />
											{:else}
												<span class="tag-emoji">{td.project.emojiText}</span>
											{/if}
													<span class="tag-name">{td.project.name}</span>
												</div>
											</div>
											<svg class="tag-cover tag-shadow" style={td.shadowRectStyle} viewBox={td.shadowViewBox}>
											<defs>
												<filter id="navShadowBlur-{td.project.id}" x="-50%" y="-50%" width="200%" height="200%">
													<feGaussianBlur stdDeviation="1" />
												</filter>
											</defs>
											<g filter="url(#navShadowBlur-{td.project.id})">
												<path d={td.shadowTopPath} fill="none" stroke="rgba(0,0,0,0.6)" stroke-width="6" vector-effect="non-scaling-stroke" />
												<path d={td.shadowLeftPath} fill="none" stroke="rgba(0,0,0,0.6)" stroke-width="6" vector-effect="non-scaling-stroke" />
												<path d={td.shadowWeakPath} fill="none" stroke="rgba(0,0,0,0.18)" stroke-width="5" vector-effect="non-scaling-stroke" />
											</g>
										</svg>
												<div bind:this={sheenEls[i]} class="tag-sheen" style={td.windowStyle}></div>
										</a>
									</div>
								</div>
							</div>
						</div>
					{/each}

					</div><!-- /bundle-sway -->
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
		stroke: #1d1d1b;
		stroke-width: 2px;
	}

	.logo-circle {
		stroke-miterlimit: 10;
	}

	.logo-dot {
		fill: #fff;
		stroke: #1d1d1b;
		stroke-width: 2px;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.logo-bump {
		fill: none;
		stroke: #1d1d1b;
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

	.nav-keyring {
		position: absolute;
		left: -75px;
		top: -65px;
		z-index: 5;
		pointer-events: none;
	}

	.keyring-img {
		display: block;
		width: 150px;
		height: auto;
		max-width: none;
		pointer-events: none;
		user-select: none;
	}

	.fan-arm {
		position: absolute;
		top: 0; left: 0;
		transform-origin: 0 0;
		pointer-events: none;
	}
	.fan-front { z-index: 8; }

	.drop-anim {
		transform-origin: 0 0;
		animation: dropFade 0.15s ease both;
		animation-delay: var(--drop-delay);
	}
	@keyframes dropFade {
		from { opacity: 0; }
		to   { opacity: 1; }
	}

	/* RAF controls transform — no CSS animation here */
	.sway-arm {
		transform-origin: 0 0;
		will-change: transform;
	}

	.tag-scaled {
		position: absolute;
		top: 25px; left: 0;
		transform-origin: 0 0;
		transform: scale(0.65) translate(-208px, -11px);
	}

	/* ── Tag internals (identical to GarlandTag) ─────── */
	.tag-shell { position: relative; width: 416px; height: 416px; }

	.tag-img { width: 416px; height: auto; min-height: 416px; pointer-events: none; user-select: none; }
	.ring-back  { position: relative; z-index: 1; }
	.ring-front { position: relative; z-index: 10; }

	.dangling-key {
		position: absolute;
		top: 94px; left: 82px;
		width: 240px; height: auto;
		z-index: 0;
		transform-origin: 49.1% 13.7%;
		pointer-events: none; user-select: none;
		will-change: transform;
	}

	.tag-btn {
		position: relative;
		display: block;
		width: 416px; height: 416px;
		border: none; background: none; outline: none;
		appearance: none; -webkit-appearance: none;
		cursor: pointer; padding: 0;
		pointer-events: auto;
		clip-path: polygon(30% 0%, 70% 0%, 72% 22%, 75% 30%, 75% 90%, 65% 97%, 32% 97%, 22% 90%, 22% 30%, 25% 22%);
	}

	.tag-cover {
		position: absolute;
		top: 34%; left: 39%; width: 20%; height: 44%;
		z-index: 2;
		pointer-events: none; user-select: none;
	}
	.tag-cover-text {
		display: flex; flex-direction: row;
		align-items: center; justify-content: flex-start;
		gap: 4px;
		background: linear-gradient(90deg, #e9e8e5 0%, #ffffff 100%);
		writing-mode: vertical-rl; text-orientation: mixed;
		text-align: center; line-height: 1.15; padding: 14px 4px 6px 4px;
		overflow: hidden;
	}

	.tag-text-inner {
		display: flex; flex-direction: row;
		align-items: center; justify-content: flex-start;
		gap: 8px;
	}

	/* Rounded helper rect (not clipped to the precise window trapezoid) that
	   exists purely to carry a smooth inset shadow — box-shadow blends
	   naturally around rounded corners, unlike two separately-positioned
	   background-gradient strips which left a visible seam at the corner. */
	.tag-shadow {
		position: absolute;
		z-index: 2;
		pointer-events: none;
		overflow: visible;
	}

	.tag-emoji { font-size: 40px; line-height: 1; display: inline-block; width: 40px; height: 40px; object-fit: contain; transform: rotate(90deg); }
	.tag-name { font-size: 13px; font-weight: 700; color: #1a1a2e; word-break: break-word; }

	.tag-sheen {
		position: absolute;
		top: 34%; left: 39%; width: 20%; height: 44%;
		z-index: 3; pointer-events: none; overflow: hidden;
		background: linear-gradient(
			110deg,
			rgba(0,0,0,0) 0%, rgba(0,0,0,0) 35%,
			rgba(0,0,0,0.1) 47%, rgba(0,0,0,0.14) 50%,
			rgba(0,0,0,0.1) 53%, rgba(0,0,0,0) 65%,
			rgba(0,0,0,0) 100%
		);
		background-size: 300% 100%;
		will-change: background-position;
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
