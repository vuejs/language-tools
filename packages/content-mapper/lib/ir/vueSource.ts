import { computed, signal } from 'alien-signals';
import type { IR, IRPipeline, TypeScript, VueCompilerOptions, VueFormat, VueFormatResult } from '../types.js';
import { useIR } from './reactiveIR.js';
import { createScriptAnalysis, type ScriptAnalysis } from './scriptAnalysis.js';
import { getTextChange } from './textChange.js';

/**
 * A Vue file read into its IR and script analysis, which update in place when its text changes. It knows
 * nothing of generated code: each consumer, such as the language service or a Content Mapper, builds its own on top.
 */
export function createVueSource(
	ts: TypeScript,
	vueCompilerOptions: VueCompilerOptions,
	pipeline: IRPipeline,
	fileName: string,
	text: string,
	identity?: string,
) {
	return new VueSource(ts, vueCompilerOptions, pipeline, fileName, text, identity);
}

export class VueSource {
	readonly ir: IR;
	readonly analysis: ScriptAnalysis;

	private _text: {
		(): string;
		(newText: string): void;
	};
	private _formatResult: () => ReturnType<typeof this.parse>;

	get text() {
		return this._text();
	}

	constructor(
		ts: TypeScript,
		readonly vueCompilerOptions: VueCompilerOptions,
		pipeline: IRPipeline,
		readonly fileName: string,
		text: string,
		/** What names the component wherever its type is read (`createComponentIdentities`): by default its file name. */
		readonly identity: string = fileName,
	) {
		this._text = signal(text);
		this._formatResult = computed(lastResult => this.parse(pipeline, lastResult));
		this.ir = useIR(
			ts,
			pipeline,
			fileName,
			this._text,
			() => this._formatResult()?.result,
		);
		this.analysis = createScriptAnalysis(ts, vueCompilerOptions, fileName, this.ir);
	}

	update(newText: string) {
		this._text(newText);
	}

	private parse(
		pipeline: IRPipeline,
		lastResult?: {
			text: string;
			result: VueFormatResult;
			format: VueFormat;
		},
	) {
		const { text } = this;
		const updated = lastResult?.format.update?.(lastResult.result, getTextChange(lastResult.text, text));
		if (updated) {
			return { text, format: lastResult!.format, result: updated };
		}
		const parsed = pipeline.parse(this.fileName, text);
		if (parsed) {
			return { text, ...parsed };
		}
	}
}
