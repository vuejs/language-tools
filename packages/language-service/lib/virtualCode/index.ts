import { type IScriptSnapshot, SpanMapKind, type SpanMapSegment, type VirtualCode } from '@volar/language-service';
import {
	allFeatures,
	type BuiltInFormat,
	createVueSource,
	type IRPipeline,
	isBuiltInFormat,
	type ScriptAnalysis,
	type TypeScript,
	type VueCompilerOptions,
	type VueSource,
} from '@vue/content-mapper';
import { computed } from 'alien-signals';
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

/** The virtual code of a Vue file for the language service: its `VueSource` and the embedded documents of it. */
export class VueVirtualCode implements VirtualCode {
	readonly id = 'main';
	readonly source: VueSource;

	private _embeddedCodes: () => VirtualCode[];
	private _mappings: () => SpanMapSegment[];

	get languageId() {
		return getRootLanguageId(this.vueCompilerOptions);
	}
	get snapshot() {
		return this.source.snapshot;
	}
	get ir() {
		return this.source.ir;
	}
	/** @deprecated use `ir` instead */
	get sfc() {
		return this.source.ir;
	}
	get embeddedCodes() {
		return this._embeddedCodes();
	}
	get mappings() {
		return this._mappings();
	}
	get scriptAnalysis(): ScriptAnalysis {
		return this.source.analysis;
	}

	constructor(
		public fileName: string,
		public initSnapshot: IScriptSnapshot,
		public vueCompilerOptions: VueCompilerOptions,
		pipeline: IRPipeline,
		/** The TypeScript AST API that parsed this file, which the plugins read its script ASTs with. */
		public readonly ts: TypeScript,
	) {
		this.source = createVueSource(ts, vueCompilerOptions, pipeline, fileName, initSnapshot);
		this._embeddedCodes = useEmbeddedCodes(ts, this.source.ir);
		this._mappings = computed(() => {
			const length = this.source.snapshot.getLength();
			return [{
				virtualStart: 0,
				virtualEnd: length,
				originalStart: 0,
				originalEnd: length,
				kind: SpanMapKind.Verbatim,
				features: allFeatures,
			}];
		});
	}

	update(newSnapshot: IScriptSnapshot) {
		this.source.update(newSnapshot);
	}
}
