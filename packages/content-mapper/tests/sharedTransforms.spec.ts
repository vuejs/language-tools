import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, test } from 'node:test';
import { LspDocument, type LspServer, startLspServer } from './lsp.ts';
import { repositoryRoot } from './utils.ts';

const workspace = path.join(repositoryRoot, 'test-workspace/content-mapper-shared');
const projects = ['a', 'b'];
const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vue-shared-transforms-')), 'transforms.log');
let server: LspServer | undefined;

after(() => {
	server?.close();
	for (const project of projects) {
		fs.rmSync(path.join(workspace, project, 'node_modules'), { recursive: true, force: true });
	}
	fs.rmSync(path.dirname(log), { recursive: true, force: true });
});

test('projects with different tsconfig files but the same effective options share a transform', async () => {
	// Like a pnpm workspace, each project reaches the same Vue package through its own `node_modules`.
	for (const project of projects) {
		const link = path.join(workspace, project, 'node_modules/vue');
		fs.rmSync(link, { recursive: true, force: true });
		fs.mkdirSync(path.dirname(link), { recursive: true });
		fs.symlinkSync(path.join(repositoryRoot, 'test-workspace/node_modules/vue'), link, 'junction');
	}
	fs.writeFileSync(log, '');

	server = await startLspServer(workspace, {
		NODE_OPTIONS: `--require ${JSON.stringify(path.join(import.meta.dirname, 'fixtures/countTransforms.cjs'))}`,
		VUE_CONTENT_MAPPER_TRANSFORM_LOG: log,
	}, path.join(repositoryRoot, 'test-workspace'));
	for (const project of projects) {
		const main = new LspDocument(path.join(workspace, project, 'main.ts'));
		main.open(server, 'typescript');
		const report: { items: unknown[] } = await server.request('textDocument/diagnostic', {
			textDocument: { uri: main.uri },
		});
		assert.deepStrictEqual(report.items, []);
	}

	const transformed = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
	assert.deepStrictEqual(transformed.map(fileName => path.relative(workspace, fileName)), ['Shared.vue']);
});
