// TEMPORARY (experiment 1 of handoff/merge-v4-1206/notes.md): prints how the package copy of builtinPlugins.spec.ts
// resolves `alien-signals` on this platform. It asserts nothing; it is removed with the experiment.
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { test } from 'node:test';
import { repositoryRoot } from './utils.ts';

const packageRoot = path.resolve(import.meta.dirname, '..');

test('PROBE: resolution of alien-signals from a package copy', () => {
	const out: string[] = [];
	const say = (label: string, run: () => unknown) => {
		let value: unknown;
		try {
			value = run();
		}
		catch (err) {
			value = 'THROWS ' + String((err as Error).message).split('\n')[0];
		}
		out.push(`PROBE ${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
	};
	const describeLink = (file: string) => {
		const stat = fs.lstatSync(file);
		return {
			symlink: stat.isSymbolicLink(),
			directory: stat.isDirectory(),
			link: stat.isSymbolicLink() ? fs.readlinkSync(file) : undefined,
			real: fs.realpathSync(file),
			native: fs.realpathSync.native(file),
		};
	};
	const workspace = fs.mkdtempSync(path.join(repositoryRoot, 'test-workspace', '.probe-'));
	try {
		const copy = path.join(workspace, 'node_modules/@vue/content-mapper');
		fs.mkdirSync(path.join(copy, 'lib/mapper'), { recursive: true });
		fs.copyFileSync(path.join(packageRoot, 'package.json'), path.join(copy, 'package.json'));
		const entry = path.join(copy, 'lib/mapper/probe.js');
		fs.writeFileSync(
			entry,
			`const fs = require('node:fs');\n`
				+ `const out = {};\n`
				+ `try { out.resolved = require.resolve('alien-signals'); } catch (err) { out.error = String(err.message).split('\\n')[0]; }\n`
				+ `out.candidates = require.resolve.paths('alien-signals').slice(0, 7).map(p => [p, fs.existsSync(p), fs.existsSync(p + '/alien-signals/package.json')]);\n`
				+ `console.log(JSON.stringify(out));\n`,
		);
		fs.symlinkSync(path.join(packageRoot, 'node_modules'), path.join(copy, 'node_modules'), 'junction');

		say('platform', () => `${process.platform} node ${process.version}`);
		say('NODE_PATH', () => process.env.NODE_PATH ?? '(unset)');
		say('NODE_OPTIONS', () => process.env.NODE_OPTIONS ?? '(unset)');
		say('packageRoot', () => packageRoot);
		say(
			'real package resolves alien-signals to',
			() => createRequire(path.join(packageRoot, 'lib/mapper/contentMapper.js')).resolve('alien-signals'),
		);
		say('real package: node_modules entries', () => fs.readdirSync(path.join(packageRoot, 'node_modules')));
		say('real package: alien-signals link', () => describeLink(path.join(packageRoot, 'node_modules/alien-signals')));
		say('real package: node_modules', () => describeLink(path.join(packageRoot, 'node_modules')));
		say('copy: node_modules link', () => describeLink(path.join(copy, 'node_modules')));
		say('copy: node_modules entries', () => fs.readdirSync(path.join(copy, 'node_modules')));
		say('copy: alien-signals link', () => describeLink(path.join(copy, 'node_modules/alien-signals')));
		say(
			'copy: alien-signals/package.json exists',
			() => fs.existsSync(path.join(copy, 'node_modules/alien-signals/package.json')),
		);
		const child = (label: string, args: string[], env: NodeJS.ProcessEnv) =>
			say(label, () => {
				const result = spawnSync(process.execPath, [...args, entry], { encoding: 'utf8', cwd: repositoryRoot, env });
				return (result.stdout + result.stderr).trim().split('\n').slice(0, 3).join(' | ');
			});
		const { NODE_PATH: _nodePath, ...withoutNodePath } = process.env;
		child('child from the copy, no NODE_PATH', [], withoutNodePath);
		child('child from the copy, --preserve-symlinks', ['--preserve-symlinks'], withoutNodePath);
		child('child from the copy, inherited env', [], process.env);

		// the same with a directory symlink instead of a junction, where the platform allows one
		say('unlink the junction', () => fs.unlinkSync(path.join(copy, 'node_modules')));
		say('symlink type dir', () => {
			fs.symlinkSync(path.join(packageRoot, 'node_modules'), path.join(copy, 'node_modules'), 'dir');
			return describeLink(path.join(copy, 'node_modules'));
		});
		child('child from the copy with a dir symlink, no NODE_PATH', [], withoutNodePath);
	}
	finally {
		fs.rmSync(workspace, { recursive: true, force: true });
		say(
			'after cleanup: real alien-signals still there',
			() => fs.existsSync(path.join(packageRoot, 'node_modules/alien-signals/package.json')),
		);
		console.log(out.join('\n'));
	}
});
