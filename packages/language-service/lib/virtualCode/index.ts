import { SpanMapKind, type SpanMapSegment, type VirtualCode } from '@volar/language-service';
import {
	allFeatures,
	type BuiltInFormat,
	createScriptAnalysis,
	createVueSource,
	type IR,
	type IRPipeline,
	isBuiltInFormat,
	type ScriptAnalysis,
	type TypeScript,
	type VueCompilerOptions,
	type VueSource,
} from '@vue/content-mapper';
import { useEmbeddedCodes } from './embeddedCodes.js';

export { type Code, embeddedCodeIds, rootTagsLanguageId, structureFeatures } from './embeddedDocument.js';

const rootLanguageIds: Record<BuiltInFormat, string> = {
	sfc: 'vue',
	vitepress: 'markdown',
	'petite-vue': 'html',
};

function getRootLanguageId({ format }: VueCompilerOptions) {
	return isBuiltInFormat(format) ? rootLanguageIds[format] : 'vue';
}

/**
 * One version of a Vue file for the language service: its IR and the embedded documents of it. It never changes. A later version
 * that is given this one as `old` takes over the cells that it was computed with, so that only what the edit changed is computed
 * again; a second one starts with cells of its own.
 */
export class VueVirtualCode implements VirtualCode {
	readonly id = 'main';
	readonly languageId: string;
	readonly ir: IR;
	readonly scriptAnalysis: ScriptAnalysis;
	readonly embeddedCodes: VirtualCode[];
	readonly mappings: SpanMapSegment[];

	private cells: Cells | undefined;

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
		old?: VueVirtualCode,
	) {
		let cells = old?.cells;
		if (cells) {
			old!.cells = undefined;
			cells.source.update(text);
		}
		else {
			const source = createVueSource(ts, vueCompilerOptions, withoutTemplateUpdate(pipeline), fileName, text);
			cells = { source, getEmbeddedCodes: useEmbeddedCodes(ts, source.ir) };
		}
		this.cells = cells;
		this.languageId = getRootLanguageId(vueCompilerOptions);
		this.embeddedCodes = cells.getEmbeddedCodes();
		this.ir = readIR(cells.source.ir);
		this.scriptAnalysis = createScriptAnalysis(ts, vueCompilerOptions, fileName, this.ir);
		this.mappings = [{
			virtualStart: 0,
			virtualEnd: text.length,
			originalStart: 0,
			originalEnd: text.length,
			kind: SpanMapKind.Verbatim,
			features: allFeatures,
		}];
	}
}

interface Cells {
	source: VueSource;
	getEmbeddedCodes: () => VirtualCode[];
}

/** The template AST of the version before stays as it is: a template is compiled again instead of updated in place. */
function withoutTemplateUpdate(pipeline: IRPipeline): IRPipeline {
	return {
		...pipeline,
		compileTemplate(...args) {
			const compiled = pipeline.compileTemplate(...args);
			return compiled && { result: compiled.result, compiler: { ...compiled.compiler, update: undefined } };
		},
	};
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
