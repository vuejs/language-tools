import * as fs from 'node:fs';
import * as path from 'node:path';
import { expect, test } from 'vitest';

const root = path.resolve(__dirname, '..');
const upstream: { adapted: { repo: string; path: string; adaptedIn: string; commit: string }[] } = JSON.parse(
	fs.readFileSync(path.resolve(root, 'scripts/upstream.json'), 'utf8'),
);

// scripts/sync-upstream.ts records the latest upstream commit of each file that was adapted by hand.
// When this fails: port what applies from that commit, then note it in the adapted file's header.
for (const { repo, path: upstreamPath, adaptedIn, commit } of upstream.adapted) {
	test(`${adaptedIn} is based on the latest ${repo}/${upstreamPath}`, () => {
		expect(fs.readFileSync(path.resolve(root, adaptedIn), 'utf8')).toContain(commit);
	});
}
