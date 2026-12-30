import type { GeneratedCode, VirtualCode } from '@volar/language-service';
import {
	createVueSource,
	type IR,
	type IRPipeline,
	type ScriptAnalysis,
	type TypeScript,
	type VueCompilerOptions,
	type VueSource,
} from '@vue/content-mapper';
import { createScriptAnalysis } from '@vue/content-mapper/lib/ir/scriptAnalysis.js';
import { useEmbeddedCodes } from './embeddedCodes.js';

export { type Code, embeddedCodeIds, rootTagsLanguageId, structureFeatures } from './embeddedDocument.js';

/**
 * One version of a Vue file for the language service: what is read from one text, and the embedded codes of it. It stays as it is
 * when the file is edited, for the requests that read it. The next version takes over its cells, so that only what the edit changed
 * is computed again.
 */
export class VueVirtualCode implements GeneratedCode {
	readonly ir: IR;
	readonly scriptAnalysis: ScriptAnalysis;
	readonly embeddedCodes: readonly VirtualCode[];

	/** The cells of the file, which hold what the version that was made last read. */
	readonly source: VueSource;
	private readonly _embeddedCodes: () => VirtualCode[];

	/** @deprecated use `ir` instead */
	get sfc() {
		return this.ir;
	}

	constructor(
		readonly fileName: string,
		readonly text: string,
		readonly vueCompilerOptions: VueCompilerOptions,
		pipeline: IRPipeline,
		/** The TypeScript AST API that parsed this file, which the plugins read its script ASTs with. */
		readonly ts: TypeScript,
		/** An earlier version. */
		old?: VueVirtualCode,
	) {
		this.source = old?.source ?? createVueSource(ts, vueCompilerOptions, pipeline, fileName, text);
		this._embeddedCodes = old?._embeddedCodes ?? useEmbeddedCodes(ts, this.source.ir);
		this.source.update(text);
		this.embeddedCodes = this._embeddedCodes();
		this.ir = readIR(this.source.ir);
		this.scriptAnalysis = createVersionAnalysis(this);
	}
}

/**
 * The analysis of the version that it is given. While the cells of the file hold its text, it is theirs, which have what the last edit
 * did not change. An analysis of its own is made for a request that reads it after an edit. The blocks in the template scope can be
 * those of the cells, which show the text after an edit: `forEachScopeExpressions` gives those of the version.
 */
function createVersionAnalysis({ ts, vueCompilerOptions, fileName, text, ir, source }: VueVirtualCode) {
	let own: ScriptAnalysis | undefined;
	const getAnalysis = () =>
		source.text === text
			? source.analysis
			: own ??= createScriptAnalysis(ts, vueCompilerOptions, fileName, ir);
	const analysis: Partial<Record<keyof ScriptAnalysis, () => unknown>> = {};
	for (const name of Object.keys(source.analysis) as (keyof ScriptAnalysis)[]) {
		analysis[name] = () => getAnalysis()[name]();
	}
	return analysis as ScriptAnalysis;
}

/** The present values of the cells of `ir`. */
function readIR(ir: IR): IR {
	return {
		...readCells(ir),
		template: ir.template && readCells(ir.template),
		script: ir.script && readCells(ir.script),
		scriptSetup: ir.scriptSetup && readCells(ir.scriptSetup),
		styles: [...ir.styles].map(readCells),
		customBlocks: [...ir.customBlocks].map(readCells),
		droppedScripts: [...ir.droppedScripts].map(readCells),
	};
}

/** A cell that throws, as with a plugin that fails, throws for those who read it only. */
function readCells<T extends object>(cells: T): T {
	const values = {} as T;
	for (const key of Object.keys(cells) as (keyof T)[]) {
		try {
			values[key] = cells[key];
		}
		catch (error) {
			Object.defineProperty(values, key, {
				enumerable: true,
				get() {
					throw error;
				},
			});
		}
	}
	return values;
}
