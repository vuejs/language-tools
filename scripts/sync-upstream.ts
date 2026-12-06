import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

// Refreshes everything this repository takes from other repositories. The sources are listed in
// `sources` below and in upstream.json; all of them are files in version control, so nothing else
// (tests included) fetches from upstream.
//
//   node scripts/sync-upstream.ts                  update the files, touch nothing else
//   node scripts/sync-upstream.ts --commit         one source at a time: update, run the tests,
//                                                  commit it if they pass, otherwise set it aside
//                                                  on the branch `ci/sync-upstream`
//   node scripts/sync-upstream.ts --commit --push  also push the commits, and open or update the
//                                                  pull request of that branch (the daily workflow)

interface Upstream {
	/** Copied as they are. */
	fetched: { url: string; file: string }[];
	/**
	 * Adapted by hand into `adaptedIn`, whose header notes the upstream commit it is based on.
	 * `commit` is the latest upstream commit of `path` on `ref` (the default branch when omitted);
	 * tests/upstream.spec.ts fails while the two differ.
	 */
	adapted: { repo: string; path: string; ref?: string; adaptedIn: string; commit: string }[];
}

interface Source {
	name: string;
	update(): void | Promise<void>;
	/** Run when the tests fail with the update, before it is set aside for a person to look at. */
	whenTestsFail?(): void;
}

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const upstreamPath = path.join(root, 'scripts/upstream.json');
const upstream: Upstream = JSON.parse(readFileSync(upstreamPath, 'utf8'));
const syncBranch = 'ci/sync-upstream';
const botName = 'github-actions[bot]';

// node reads `--test-update-snapshots` only before the file names, so it cannot be appended to `npm run test:grammar`
const updateGrammarSnapshots = 'node --test --test-isolation=none --test-update-snapshots'
	+ ' --import ./extensions/vscode/scripts/strip-node-modules-types.mjs extensions/vscode/tests/grammar.spec.ts';

const sources: Source[] = [
	{
		name: 'html data',
		update: () => run('npm run update-html-data', 'packages/language-service'),
	},
	{
		name: 'fetched files',
		async update() {
			for (const { url, file } of upstream.fetched) {
				const target = path.join(root, file);
				mkdirSync(path.dirname(target), { recursive: true });
				writeFileSync(target, await (await request(url)).text());
			}
		},
		// The grammar snapshots then show what the fetched grammar changes in the highlighting.
		whenTestsFail: () => succeeds(updateGrammarSnapshots),
	},
	{
		// The Vue grammars are generated from extensions/vscode/vue.monogram.ts by Monogram, pinned to a commit.
		name: 'monogram',
		async update() {
			const { sha } = await (await request('https://api.github.com/repos/johnsoncodehk/monogram/commits/master'))
				.json();
			const packageJsonPath = path.join(root, 'extensions/vscode/package.json');
			writeFileSync(
				packageJsonPath,
				readFileSync(packageJsonPath, 'utf8').replace(/(johnsoncodehk\/monogram#)[0-9a-f]+/, `$1${sha}`),
			);
			run('pnpm install --no-frozen-lockfile');
			run('npm run gen:grammar');
		},
		// The grammar snapshots then show what the new Monogram changes in the highlighting.
		whenTestsFail: () => succeeds(updateGrammarSnapshots),
	},
	{
		name: 'adapted files',
		async update() {
			for (const item of upstream.adapted) {
				const commits = await (await request(
					`https://api.github.com/repos/${item.repo}/commits?path=${encodeURIComponent(item.path)}${
						item.ref ? `&sha=${encodeURIComponent(item.ref)}` : ''
					}&per_page=1`,
				)).json();
				item.commit = commits[0].sha;
			}
			writeFileSync(upstreamPath, JSON.stringify(upstream, null, '\t') + '\n');
		},
	},
];

const commit = process.argv.includes('--commit');
const push = process.argv.includes('--push');

if (!commit) {
	for (const source of sources) {
		console.log(`# ${source.name}`);
		await source.update();
	}
}
else {
	if (output('git status --porcelain')) {
		throw new Error('--commit needs a clean working tree.');
	}
	const base = output('git rev-parse --abbrev-ref HEAD');
	const setAside: string[] = [];

	for (const source of sources) {
		console.log(`# ${source.name}`);
		await source.update();
		if (!output('git status --porcelain')) {
			console.log('unchanged');
			continue;
		}
		if (succeeds('npm run test')) {
			run('git add -A');
			run(`git commit -m "ci: sync upstream (${source.name})"`);
			continue;
		}
		console.log('The tests fail with this update: it is set aside for a pull request.');
		source.whenTestsFail?.();
		run('git add -A');
		setAside.push(execSync('git diff --cached --binary', { cwd: root, maxBuffer: 1 << 30 }).toString());
		run('git reset --hard');
	}

	if (push) {
		run(`git push origin HEAD:${base}`);
	}
	if (setAside.length) {
		run(`git switch -C ${syncBranch}`);
		for (const patch of setAside) {
			execSync('git apply --index --binary', { cwd: root, input: patch, stdio: ['pipe', 'inherit', 'inherit'] });
		}
		run('git commit -m "chore: sync upstream"');
		// The same change as the last run's is not pushed again.
		const changed = output('git diff --name-only HEAD~1 HEAD').split('\n').join(' ');
		const exists = succeeds(`git fetch origin ${syncBranch}`);
		const pushed = exists && succeeds(`git diff --quiet FETCH_HEAD HEAD -- ${changed}`);
		// Someone is working on the branch (porting an adapted file, say): their commits are not overwritten.
		const taken = push && exists
			&& output(`gh api "repos/{owner}/{repo}/compare/${base}...${syncBranch}" --jq ".commits[].commit.author.name"`)
				.split('\n').some(author => author !== botName);
		if (taken && !pushed) {
			console.log(`${syncBranch} has commits made by people: it is left as it is until it is merged or closed.`);
		}
		else if (push && !pushed) {
			run(`git push --force origin ${syncBranch}`);
			if (!output(`gh pr list --head ${syncBranch} --state open --json number --jq ".[].number"`)) {
				const body = path.join(root, 'scripts/sync-upstream-pr.md');
				run(`gh pr create --base ${base} --head ${syncBranch} --title "chore: sync upstream" --body-file ${body}`);
			}
		}
		run(`git switch ${base}`);
	}
	else if (push) {
		// Nothing is set aside any more: a pull request left open from an earlier run has nothing to say.
		const open = output(`gh pr list --head ${syncBranch} --state open --json number --jq ".[].number"`);
		if (open) {
			run(`gh pr close ${open} --delete-branch --comment "Everything upstream is in ${base} now."`);
		}
	}
}

function run(command: string, cwd = '.') {
	execSync(command, { cwd: path.join(root, cwd), stdio: 'inherit' });
}

function succeeds(command: string) {
	try {
		run(command);
		return true;
	}
	catch {
		return false;
	}
}

function output(command: string) {
	return execSync(command, { cwd: root }).toString().trim();
}

/** `fetch` that waits and tries again when the server is busy or limits the rate. */
async function request(url: string) {
	const token = url.startsWith('https://api.github.com/') ? process.env.GH_TOKEN : undefined;
	// A request that gets no answer is a failed attempt too: a source's tests can run for minutes between two requests,
	// and the connection kept open from the first one is closed by then ("other side closed"), or never answers.
	const get = () =>
		fetch(url, {
			headers: token ? { Authorization: `Bearer ${token}` } : {},
			signal: AbortSignal.timeout(60_000),
		}).catch((error: unknown) => error instanceof Error ? error : new Error(String(error)));
	let response = await get();
	for (const seconds of [2, 8, 30]) {
		if (!(response instanceof Error) && (response.ok || (response.status !== 429 && response.status < 500))) {
			break;
		}
		await new Promise(resolve => setTimeout(resolve, seconds * 1000));
		response = await get();
	}
	if (response instanceof Error) {
		throw new Error(`${url}: ${response.message}`, { cause: response });
	}
	if (!response.ok) {
		throw new Error(`${url}: ${response.status} ${response.statusText}`);
	}
	return response;
}
