import { site } from '$lib/content';

export function generateCssVars(): string {
	const lines: string[] = [];
	for (const [key, value] of Object.entries(site.colors)) {
		lines.push(`--cfg-${key}: ${value};`);
	}
	lines.push(`--cfg-font-heading: '${site.fonts.heading}', sans-serif;`);
	lines.push(`--cfg-font-body: '${site.fonts.body}', sans-serif;`);
	return `:root {\n  ${lines.join('\n  ')}\n}`;
}
