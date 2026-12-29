import { site } from '$lib/content';

export function generateCssVars(): string {
	const colors = (values: Record<string, string>) =>
		Object.entries(values).map(([key, value]) => `--cfg-${key}: ${value};`);
	const lines = ['color-scheme: light dark;', ...colors(site.colors)];
	lines.push(`--cfg-font-heading: '${site.fonts.heading}', sans-serif;`);
	lines.push(`--cfg-font-body: '${site.fonts.body}', sans-serif;`);
	const dark = colors(site['colors-dark']);
	return `:root {\n  ${lines.join('\n  ')}\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n    ${dark.join('\n    ')}\n  }\n}`;
}
