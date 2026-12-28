// @ts-nocheck
// Downloads Satoshi from Fontshare into static/fonts/satoshi/ if it is missing.
// The licence allows hosting it on this website, but not passing the files on
// through a public repository, so the folder is ignored by git.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = 'https://api.fontshare.com/v2/fonts/download/satoshi';
const FOLDER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../static/fonts/satoshi');
const FILES = [
	...['LightItalic', 'Regular', 'Bold'].map((style) => `Fonts/WEB/fonts/Satoshi-${style}.woff2`),
	'License/FFL.txt'
];

export async function fetchFonts() {
	if (FILES.every((file) => existsSync(path.join(FOLDER, path.basename(file))))) return;

	const temp = await mkdtemp(path.join(os.tmpdir(), 'satoshi-'));
	try {
		const response = await fetch(SOURCE);
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const zip = path.join(temp, 'satoshi.zip');
		await writeFile(zip, Buffer.from(await response.arrayBuffer()));
		await mkdir(FOLDER, { recursive: true });
		execFileSync('unzip', ['-qoj', zip, ...FILES.map((file) => `Satoshi_Complete/${file}`), '-d', FOLDER]);
	} catch (error) {
		throw new Error(`\n\n  Satoshi could not be downloaded from ${SOURCE}\n  ${error.message}\n`);
	} finally {
		await rm(temp, { recursive: true });
	}
}
