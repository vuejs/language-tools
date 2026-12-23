import type { CodeMapping, VirtualCode } from '@volar/language-core';
import type { SFCParseResult } from '@vue/compiler-sfc';
import { computed, signal } from 'alien-signals';
import type * as ts from 'typescript';
import { codeFeatures } from '../codegen/codeFeatures';
import { tsCodegen } from '../plugins/vue-tsx';
import type { IR, VueCompilerOptions, VueLanguagePluginReturn } from '../types';
import { useEmbeddedCodes, type VueEmbeddedVirtualCode } from './embeddedCodes';
import { useIR } from './ir';

/**
 * A version of a file, which only `update` changes. A later version that is given this one as `old` takes over the cells
 * it was computed with, so that only what the edit changed is computed again; a second one starts with cells of its own.
 */
export class VueVirtualCode implements VirtualCode {
	readonly id = 'main';
	readonly vueSfc: SFCParseResult | undefined;
	readonly ir: IR;
	readonly text: string;
	readonly mappings: CodeMapping[];
	readonly embeddedCodes: VueEmbeddedVirtualCode[];
	private cells: Cells | undefined;

	/** @deprecated use `ir` instead */
	get sfc() {
		return this.ir;
	}

	constructor(
		readonly fileName: string,
		readonly languageId: string,
		readonly snapshot: ts.IScriptSnapshot,
		readonly vueCompilerOptions: VueCompilerOptions,
		private readonly plugins: VueLanguagePluginReturn[],
		private readonly ts: typeof import('typescript'),
		old?: VueVirtualCode,
	) {
		let cells: Cells | undefined;
		if (old?.cells && old.plugins === plugins && old.fileName === fileName && old.languageId === languageId) {
			cells = old.cells;
			old.cells = undefined;
			cells.setSnapshot(snapshot);
		}
		else {
			cells = createCells(fileName, languageId, snapshot, plugins, ts);
		}
		this.embeddedCodes = cells.getEmbeddedCodes();
		this.vueSfc = cells.getSfc();
		this.ir = toPlainIR(cells.ir);
		const codegen = tsCodegen.get(cells.ir);
		if (codegen) {
			tsCodegen.set(this.ir, toPlainCodegen(codegen));
		}
		this.text = snapshot.getText(0, snapshot.getLength());
		this.mappings = [{
			sourceOffsets: [0],
			generatedOffsets: [0],
			lengths: [this.text.length],
			data: codeFeatures.full,
		}];
		this.cells = cells;
	}

	/** For a host of Volar.js 2.4, which keeps one code for a file. One of 2.5 makes another with this one as `old`. */
	update(snapshot: ts.IScriptSnapshot) {
		const { fileName, languageId, vueCompilerOptions, plugins, ts } = this;
		Object.assign(this, new VueVirtualCode(fileName, languageId, snapshot, vueCompilerOptions, plugins, ts, this));
	}
}

type Cells = ReturnType<typeof createCells>;

function createCells(
	fileName: string,
	languageId: string,
	initSnapshot: ts.IScriptSnapshot,
	plugins: VueLanguagePluginReturn[],
	ts: typeof import('typescript'),
) {
	const getSnapshot = signal(initSnapshot);
	const getParsed = computed<ReturnType<typeof parseSfc>>(last =>
		parseSfc(fileName, languageId, getSnapshot(), plugins, last)
	);
	const getSfc = () => getParsed()?.result;
	const ir = useIR(ts, plugins, fileName, getSnapshot, getSfc);
	return {
		setSnapshot: (snapshot: ts.IScriptSnapshot) => getSnapshot(snapshot),
		getSfc,
		ir,
		getEmbeddedCodes: useEmbeddedCodes(plugins, fileName, ir),
	};
}

function toPlainIR(ir: IR): IR {
	return {
		content: ir.content,
		comments: ir.comments,
		vapor: ir.vapor,
		template: ir.template && { ...ir.template },
		script: ir.script && { ...ir.script },
		scriptSetup: ir.scriptSetup && { ...ir.scriptSetup },
		styles: [...ir.styles].map(style => ({ ...style })),
		customBlocks: [...ir.customBlocks].map(block => ({ ...block })),
	};
}

function toPlainCodegen<T extends Record<string, () => unknown>>(codegen: T): T {
	return Object.fromEntries(
		Object.entries(codegen).map(([name, get]) => {
			try {
				const value = get();
				return [name, () => value];
			}
			catch (error) {
				return [name, () => {
					throw error;
				}];
			}
		}),
	) as T;
}

function parseSfc(
	fileName: string,
	languageId: string,
	snapshot: ts.IScriptSnapshot,
	plugins: VueLanguagePluginReturn[],
	last: { snapshot: ts.IScriptSnapshot; result: SFCParseResult; plugin: VueLanguagePluginReturn } | undefined,
) {
	const text = snapshot.getText(0, snapshot.getLength());
	if (last?.plugin.updateSFC && !last.result.errors.length) {
		const change = snapshot.getChangeRange(last.snapshot);
		if (change) {
			// `updateSFC` changes the result it is given, which the last version still has
			const descriptor = { ...clone(last.result.descriptor), source: text };
			const result = last.plugin.updateSFC({ descriptor, errors: [] }, {
				start: change.span.start,
				end: change.span.start + change.span.length,
				newText: text.slice(change.span.start, change.span.start + change.newLength),
			});
			if (result) {
				return { snapshot, plugin: last.plugin, result };
			}
		}
	}
	for (const plugin of plugins) {
		const result = plugin.parseSFC2?.(fileName, languageId, text) ?? plugin.parseSFC?.(fileName, text);
		if (result) {
			return { snapshot, plugin, result };
		}
	}
}

function clone<T>(value: T): T {
	if (Array.isArray(value)) {
		return value.map(clone) as T;
	}
	if (typeof value === 'object' && value) {
		const result: Record<string, unknown> = {};
		for (const key in value) {
			result[key] = clone(value[key]);
		}
		return result as T;
	}
	return value;
}
