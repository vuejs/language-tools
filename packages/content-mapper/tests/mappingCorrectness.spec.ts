import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { after, test } from 'node:test';
import type { API } from 'typescript/sync' with { 'resolution-mode': 'import' };
import { resolveMapperOptions } from '../lib/mapper/mapperOptions.js';
import { scriptFeatures } from '../lib/mappings/features.js';
import { readFileIfExists } from '../lib/options/readFileIfExists.js';
import { SpanMapKind } from '../lib/protocol.js';
import { addTextEnds, toSpanMappings } from '../lib/result/spanMappings.js';
import { createSource, generateFromSource, repositoryRoot } from './utils.ts';

const require = createRequire(import.meta.url);

const workspace = path.join(repositoryRoot, 'test-workspace');
const { API: TypeScriptAPI }: { API: typeof API } = require('typescript/sync');
const api = new TypeScriptAPI();
after(() => api.close());

interface MapperEntry {
	package: string;
	extensions?: string[];
	options?: Record<string, unknown>;
}

function readContentMappers(configFile: string): MapperEntry[] | undefined {
	const config = api.readConfigFile(configFile).config as
		| { contentMappers?: MapperEntry[]; extends?: unknown }
		| undefined;
	if (config?.contentMappers) {
		return config.contentMappers;
	}
	if (typeof config?.extends === 'string') {
		return readContentMappers(path.resolve(path.dirname(configFile), config.extends));
	}
}

function findMapperEntry(fileName: string): [configFile: string | undefined, entry: MapperEntry | undefined] {
	for (let dir = path.dirname(fileName); dir.startsWith(workspace); dir = path.dirname(dir)) {
		const configFile = path.join(dir, 'tsconfig.json');
		if (fs.existsSync(configFile)) {
			const entry = readContentMappers(configFile)
				?.filter(entry => entry.package === '@vue/content-mapper')
				.find(entry => entry.extensions?.some(extension => fileName.endsWith(extension)));
			if (entry) {
				return [configFile, entry];
			}
		}
	}
	return [undefined, undefined];
}

// its plugin makes the code generation throw, which failed-codegen.spec.ts checks
const failedCodegen = path.join(workspace, 'tsc/_failed_#6456/main.vue');

function findVueFiles(dir: string): string[] {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			return entry.name === 'node_modules' ? [] : findVueFiles(fullPath);
		}
		return entry.name.endsWith('.vue') ? [fullPath] : [];
	}).sort();
}

// Snapshots only show that the mappings did not change; these checks show that they are right.
test('every mapping of the workspace maps its chars to the right source chars', () => {
	const files = findVueFiles(workspace).filter(fileName => fileName !== failedCodegen);
	const wrong: string[] = [];
	let checked = 0;

	for (const fileName of files) {
		const [configFile, entry] = findMapperEntry(fileName);
		const { vueOptions } = resolveMapperOptions(readFileIfExists, configFile, entry?.options);
		const content = fs.readFileSync(fileName, 'utf8');
		const { text, mappings: segments } = generateFromSource(createSource(fileName, content, vueOptions));
		const report = (problem: string) => wrong.push(`${path.relative(workspace, fileName)}: ${problem}`);
		const copies = toSpanMappings(segments, text, content);
		const mappings = addTextEnds(copies, content);
		// the ends that are added answer no question about a place of the file
		assert.deepStrictEqual(mappings.filter(mapping => mapping[5]), copies.filter(mapping => mapping[5]), fileName);
		const seen = new Set<string>();
		let previousStart = 0;
		let coveredEnd = 0;
		let previous: (typeof mappings)[number] | undefined;
		for (const mapping of mappings) {
			const [virtualStart, virtualLength, originalStart, originalLength, kind, features] = mapping;
			const key = mapping.join();
			checked++;
			if (seen.has(key)) {
				report(`duplicate mapping ${key}`);
			}
			seen.add(key);
			if (virtualStart < previousStart) {
				report(`mapping ${key} is out of order`);
			}
			previousStart = virtualStart;
			if (
				virtualStart < 0 || virtualStart + virtualLength > text.length
				|| originalStart < 0 || originalStart + originalLength > content.length
			) {
				report(`mapping ${key} is out of bounds`);
			}
			// the host takes the first mapping that starts at a place for all that starts there: a name would have no range
			if (previous?.[0] === virtualStart && !previous[1] && /\S/.test(text.charAt(virtualStart)) && virtualLength) {
				report(`mapping ${key} starts with code where the empty one before it is`);
			}
			// several places where names are listed can be one in the code, but the end of a text is that of this text alone
			if (previous?.[0] === virtualStart && !previous[1] && !virtualLength && !(previous[5] && features)) {
				report(`mapping ${key} is empty where another empty one is`);
			}
			if (virtualLength) {
				if (virtualStart < coveredEnd) {
					report(`mapping ${key} overlaps a previous one`);
				}
				coveredEnd = Math.max(coveredEnd, virtualStart + virtualLength);
			}
			if (
				kind === SpanMapKind.Verbatim
				&& (virtualLength !== originalLength
					|| text.slice(virtualStart, virtualStart + virtualLength)
						!== content.slice(originalStart, originalStart + originalLength))
			) {
				report(`verbatim mapping ${key} does not copy its source`);
			}
			// a copy of script code is one cut unless something is placed between its parts
			if (
				kind === SpanMapKind.Verbatim
				&& features === scriptFeatures
				&& previous?.[4] === SpanMapKind.Verbatim
				&& previous[5] === features
				&& previous[0] + previous[1] === virtualStart
				&& previous[2] + previous[3] === originalStart
			) {
				report(`mapping ${key} continues the previous one`);
			}
			previous = mapping;
		}
	}

	assert.ok(files.length > 400);
	assert.ok(checked > 10000);
	assert.deepStrictEqual(wrong, []);
});
