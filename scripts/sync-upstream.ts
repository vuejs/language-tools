import { readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

// Records, for each upstream file a file of this repository was adapted from by hand, the latest
// upstream commit that touched it. A change of that commit is the notice that there may be
// something to port; the commit the adaptation is based on stays in the adapted file's header.

interface AdaptedFile {
	repo: string;
	path: string;
	adaptedIn: string;
	commit?: string;
}

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'upstream-adapted.json');
const items: AdaptedFile[] = JSON.parse(readFileSync(file, 'utf8'));

for (const item of items) {
	item.commit = await retry(() => getLatestCommit(item.repo, item.path));
	console.log(`${item.repo}/${item.path}: ${item.commit}`);
}

writeFileSync(file, JSON.stringify(items, null, '\t') + '\n');

async function getLatestCommit(repo: string, path: string): Promise<string> {
	const token = process.env.GH_TOKEN;
	const response = await fetch(
		`https://api.github.com/repos/${repo}/commits?path=${encodeURIComponent(path)}&per_page=1`,
		{
			headers: {
				'Accept': 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28',
				...token && { 'Authorization': `Bearer ${token}` },
			},
		},
	);
	if (!response.ok) {
		throw new Error(`${repo}/${path}: ${response.status} ${response.statusText}`);
	}
	const sha: string | undefined = (await response.json())[0]?.sha;
	if (!sha) {
		throw new Error(`No commits found for ${repo}/${path}`);
	}
	return sha;
}

async function retry<T>(fn: () => Promise<T>, retries = 3, delay = 1000): Promise<T> {
	try {
		return await fn();
	}
	catch (error) {
		if (retries <= 0) {
			throw error;
		}
		console.warn(`Retrying... (${retries} left)`);
		await new Promise(resolve => setTimeout(resolve, delay));
		return retry(fn, retries - 1, delay);
	}
}
