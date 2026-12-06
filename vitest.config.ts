import * as fs from 'node:fs';
import { defineConfig } from 'vitest/config';

// TRANSITION: only the specs not yet moved to the Node.js test runner, see scripts/test-transition.ts
export default defineConfig({
	test: {
		testTimeout: 60_000,
		fileParallelism: false,
		isolate: false,
		include: JSON.parse(fs.readFileSync(new URL('./tests/vitest-specs.json', import.meta.url), 'utf8')),
	},
});
