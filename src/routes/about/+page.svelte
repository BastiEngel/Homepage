<script lang="ts">
	import Nav from '$lib/components/Nav.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import { about, responsive, site } from '$lib/content';
</script>

<Nav />

<main class="scaled relative z-[6] mx-auto max-w-5xl px-6 pt-28 pb-24 md:px-12 lg:pt-36">
	<header class="intro">
		<img {...responsive(about.tile, '(min-width: 1024px) 480px, 100vw')} alt={site.name} class="portrait" />
		<div>
			<h1 class="text-text headline">{about.headline}</h1>
			<p class="text-text-muted mt-2 text-sm">{about.fields}</p>
			<p class="text-text mt-8 whitespace-pre-line text-base lg:text-lg">{about.text}</p>
		</div>
	</header>

	{#each about.lists as list}
		<section class="list">
			<h2 class="text-text text-base font-bold lg:text-lg">{list.title}</h2>
			<ul>
				{#each list.items as item}
					<li class:dated={item.when}>
						{#if item.when}<span class="text-text-muted text-sm">{item.when}</span>{/if}
						<div>
							<p class="text-text text-base font-bold">{item.what}</p>
							{#if item.where}<p class="text-text text-base">{item.where}</p>{/if}
							{#if item.note}<p class="text-text-muted text-sm">{item.note}</p>{/if}
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/each}

	<section class="list">
		<h2 class="text-text text-base font-bold lg:text-lg">contact</h2>
		<div>
			<p class="text-text text-base lg:text-lg">{about.lookingFor}</p>
			<div class="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
				<a href="mailto:{site.email}" class="back-pill">{site.email}</a>
				{#each site.links as link}
					<a href={link.url} target="_blank" rel="noopener noreferrer" class="text-text text-sm underline">{link.name}</a>
				{/each}
			</div>
		</div>
	</section>
</main>

<Footer />

<style>
	.scaled {
		zoom: var(--project-scale);
	}

	.intro {
		display: grid;
		gap: 2rem;
	}

	.portrait {
		width: 100%;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: 1rem;
		box-shadow: 0 10px 40px rgba(0, 0, 0, 0.25), 0 4px 12px rgba(0, 0, 0, 0.15);
	}

	.headline {
		font-weight: 700;
		font-size: 34px;
		line-height: 1.2;
	}

	.list {
		display: grid;
		gap: 1rem;
		margin-top: 3rem;
		padding-top: 1.5rem;
		border-top: 1px solid var(--color-border);
	}

	li + li {
		margin-top: 1.25rem;
	}

	@media (min-width: 768px) {
		.headline {
			font-size: 52.358px;
		}

		.list {
			grid-template-columns: 1fr 3fr;
			gap: 3rem;
		}

		.dated {
			display: grid;
			grid-template-columns: 1fr 2fr;
			gap: 1.5rem;
		}
	}

	@media (min-width: 1024px) {
		.intro {
			grid-template-columns: 1fr 1.28fr;
			gap: 4rem;
			align-items: start;
		}
	}
</style>
