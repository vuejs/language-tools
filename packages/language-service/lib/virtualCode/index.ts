import { type IScriptSnapshot, SpanMapKind, type SpanMapSegment, type VirtualCode } from '@volar/language-service';
import {
	allFeatures,
	type BuiltInFormat,
	createVueSource,
	type IR,
	type IRPipeline,
	isBuiltInFormat,
	type ScriptAnalysis,
	type TypeScript,
	type VueCompilerOptions,
	type VueSource,
} from '@vue/content-mapper';
import { createScriptAnalysis } from '@vue/content-mapper/lib/ir/scriptAnalysis.js';
import { useEmbeddedCodes } from './embeddedCodes.js';

export * from './embeddedDocument.js';

const rootLanguageIds: Record<BuiltInFormat, string> = {
	sfc: 'vue',
	vitepress: 'markdown',
	'petite-vue': 'html',
};

export function getRootLanguageId({ format }: VueCompilerOptions) {
	return isBuiltInFormat(format) ? rootLanguageIds[format] : 'vue';
}

/**
 * One version of a Vue file for the language service: what is read from one text, and the embedded documents of it. It stays as it
 * is when the file is edited, for the requests that read it. The next version takes over its cells, so that only what the edit
 * changed is computed again.
 */
export class VueVirtualCode implements VirtualCode {
	readonly id = 'main';
	readonly languageId: string;
	ir!: IR;
	scriptAnalysis!: ScriptAnalysis;
	snapshot!: IScriptSnapshot;
	embeddedCodes!: VirtualCode[];
	mappings!: SpanMapSegment[];

	/** The cells of the file, which hold what the newest version read. */
	readonly source: VueSource;
	private readonly _embeddedCodes: () => VirtualCode[];

	/** @deprecated use `ir` instead */
	get sfc() {
		return this.ir;
	}

	constructor(
		public fileName: string,
		public initSnapshot: IScriptSnapshot,
		public vueCompilerOptions: VueCompilerOptions,
		pipeline: IRPipeline,
		/** The TypeScript AST API that parsed this file, which the plugins read its script ASTs with. */
		public readonly ts: TypeScript,
		/** The version that this one takes the place of. */
		old?: VueVirtualCode,
	) {
		this.languageId = getRootLanguageId(vueCompilerOptions);
		this.source = old?.source ?? createVueSource(ts, vueCompilerOptions, pipeline, fileName, getText(initSnapshot));
		this._embeddedCodes = old?._embeddedCodes ?? useEmbeddedCodes(ts, this.source.ir);
		this.update(initSnapshot);
	}

	/** Changes this version, also for the requests that read it. For a version of its own, give the constructor this one as `old`. */
	update(newSnapshot: IScriptSnapshot) {
		this.source.update(getText(newSnapshot));
		this.snapshot = newSnapshot;
		this.embeddedCodes = this._embeddedCodes();
		this.ir = readIR(this.source.ir);
		this.scriptAnalysis = createVersionAnalysis(this);
		const length = newSnapshot.getLength();
		this.mappings = [{
			virtualStart: 0,
			virtualEnd: length,
			originalStart: 0,
			originalEnd: length,
			kind: SpanMapKind.Verbatim,
			features: allFeatures,
		}];
	}
}

/**
 * The analysis of the version that it is given. While the cells of the file hold its text, it is theirs, which have what the last edit
 * did not change. An analysis of its own is made for a request that reads it after an edit. The blocks in the template scope can be
 * those of the cells, which show the text after an edit: `forEachScopeExpressions` gives those of the version.
 */
function createVersionAnalysis({ ts, vueCompilerOptions, fileName, ir, source }: VueVirtualCode) {
	let own: ScriptAnalysis | undefined;
	const getAnalysis = () =>
		source.text === ir.content
			? source.analysis
			: own ??= createScriptAnalysis(ts, vueCompilerOptions, fileName, ir);
	const analysis: Partial<Record<keyof ScriptAnalysis, () => unknown>> = {};
	for (const name of Object.keys(source.analysis) as (keyof ScriptAnalysis)[]) {
		analysis[name] = () => getAnalysis()[name]();
	}
	return analysis as ScriptAnalysis;
}

function getText(snapshot: IScriptSnapshot) {
	return snapshot.getText(0, snapshot.getLength());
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
