<script lang="ts">
	import type { Snippet } from 'svelte';
	import Nav from '$lib/components/Nav.svelte';
	import ContactForm from '$lib/components/ContactForm.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import NeonLogo from '$lib/components/NeonLogo.svelte';
	import { about, responsive, site } from '$lib/content';
</script>

{#snippet section(title: string, content: Snippet, open = false)}
	<details {open}>
		<summary class="text-text text-lg font-bold lg:text-xl">{title}</summary>
		<div class="pt-3 pb-8">{@render content()}</div>
	</details>
{/snippet}

<Nav />

<main class="scaled relative z-[6] mx-auto max-w-5xl px-6 pt-28 pb-8 md:px-12 lg:pt-36">
	<div class="portrait">
		<img {...responsive(about.tile, '(min-width: 768px) 400px, 100vw')} alt={site.name} />
		<div class="logo"><NeonLogo /></div>
	</div>

	<div>
		<h1 class="text-text headline">
			{about.headline}
		</h1>
		<p class="text-text-muted mt-2 mb-8 text-sm">{about.fields}</p>

		{#snippet profile()}
			<p class="text-text whitespace-pre-line text-base lg:text-lg">{about.text}</p>
		{/snippet}
		{@render section('profile', profile, true)}

		{#each about.lists as list}
			{#snippet items()}
				<ul>
					{#each list.items as item}
						<li class:dated={item.when}>
							{#if item.when}<span class="text-text-muted text-base">{item.when}</span>{/if}
							<div>
								<p class="text-text text-base">{item.what}</p>
								{#if item.where}<p class="text-text-muted text-base">{item.where}</p>{/if}
								{#if item.note}<p class="text-text-muted text-sm">{item.note}</p>{/if}
							</div>
						</li>
					{/each}
				</ul>
			{/snippet}
			{@render section(list.title, items)}
		{/each}

		{#snippet lookingFor()}
			<p class="text-text text-base lg:text-lg">{about.lookingFor}</p>
			<a href="mailto:{site.email}" class="back-pill mt-6">{site.email}</a>
			<div class="mt-5 flex flex-wrap gap-x-6 gap-y-3">
				{#each site.links as link}
					<a href={link.url} target="_blank" rel="noopener noreferrer" class="text-text text-sm underline">{link.name}</a>
				{/each}
			</div>
		{/snippet}
		{@render section('looking for', lookingFor, true)}
	</div>
</main>

<ContactForm />

<Footer />

<style>
	.scaled {
		zoom: var(--project-scale);
		display: grid;
		gap: 2rem;
	}

	.portrait {
		position: relative;
	}

	.portrait img {
		width: 100%;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: 1rem;
		box-shadow: 0 10px 40px rgba(0, 0, 0, 0.25), 0 4px 12px rgba(0, 0, 0, 0.15);
	}

	/* Hangs crooked on the corner */
	.logo {
		position: absolute;
		top: 0;
		left: 0;
		width: 42%;
		transform: translate(-14%, -30%) rotate(-16deg);
	}

	.headline {
		font-weight: 700;
		font-size: 34px;
		line-height: 1.2;
	}

	details {
		border-top: 1px solid var(--color-border);
	}

	summary {
		display: flex;
		justify-content: space-between;
		padding: 0.75rem 0;
		cursor: pointer;
		list-style: none;
		transition: opacity 0.2s;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary::after {
		content: '+';
		font-weight: 400;
	}

	details[open] > summary::after {
		content: '–';
	}

	summary:hover {
		opacity: 0.6;
	}

	.dated {
		display: grid;
		grid-template-columns: 6.5rem 1fr;
		gap: 1rem;
	}

	li + li {
		margin-top: 0.5rem;
	}

	.dated + .dated {
		margin-top: 1rem;
	}

	@media (min-width: 768px) {
		.scaled {
			grid-template-columns: 1fr 1.6fr;
			gap: 4rem;
			align-items: start;
		}

		/* Stays in sight next to the open sections, its upper edge is level with the small letters of the headline */
		.portrait {
			position: sticky;
			--x-height: calc(52.358px * 0.477);
			top: calc(9rem + var(--x-height));
			margin-top: var(--x-height);
		}

		.logo {
			transform: translate(-30%, -30%) rotate(-16deg);
		}

		.headline {
			font-size: 52.358px;
		}
	}
</style>
