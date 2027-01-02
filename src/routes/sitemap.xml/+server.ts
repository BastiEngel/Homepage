import { projects, site } from '$lib/content';

export const prerender = true;

export function GET() {
	const paths = ['/', '/about', '/archive', ...projects.map(({ id }) => `/projects/${id}`)];
	const urls = paths.map((path) => `\t<url><loc>${site.url}${path}</loc></url>`).join('\n');
	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
		{ headers: { 'Content-Type': 'application/xml' } }
	);
}
