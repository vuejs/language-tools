import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const upstream: { adapted: { repo: string; path: string; adaptedIn: string; commit: string }[] } = JSON.parse(
	fs.readFileSync(path.resolve(root, 'scripts/upstream.json'), 'utf8'),
);

// scripts/sync-upstream.ts records the latest upstream commit of each file that was adapted by hand.
// When this fails: port what applies from that commit, then note it in the adapted file's header.
for (const { repo, path: upstreamPath, adaptedIn, commit } of upstream.adapted) {
	test(`${adaptedIn} is based on the latest ${repo}/${upstreamPath}`, () => {
		assert.ok(fs.readFileSync(path.resolve(root, adaptedIn), 'utf8').includes(commit));
	});
}
