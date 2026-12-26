import { computed, signal } from 'alien-signals';
import type {
	IR,
	IRPipeline,
	SourceSnapshot,
	TypeScript,
	VueCompilerOptions,
	VueFormat,
	VueFormatResult,
} from '../types.js';
import { useIR } from './reactiveIR.js';
import { createScriptAnalysis, type ScriptAnalysis } from './scriptAnalysis.js';

/**
 * A Vue file read into its IR and script analysis, which update in place when its snapshot changes. It knows
 * nothing of generated code: each consumer, such as the language service or a Content Mapper, builds its own on top.
 */
export function createVueSource(
	ts: TypeScript,
	vueCompilerOptions: VueCompilerOptions,
	pipeline: IRPipeline,
	fileName: string,
	snapshot: SourceSnapshot,
	identity?: string,
) {
	return new VueSource(ts, vueCompilerOptions, pipeline, fileName, snapshot, identity);
}

export class VueSource {
	readonly ir: IR;
	readonly analysis: ScriptAnalysis;

	private _snapshot: {
		(): SourceSnapshot;
		(newSnapshot: SourceSnapshot): void;
	};
	private _formatResult: () => ReturnType<typeof this.parse>;

	get snapshot() {
		return this._snapshot();
	}

	constructor(
		ts: TypeScript,
		readonly vueCompilerOptions: VueCompilerOptions,
		pipeline: IRPipeline,
		readonly fileName: string,
		snapshot: SourceSnapshot,
		/** What names the component wherever its type is read (`createComponentIdentities`): by default its file name. */
		readonly identity: string = fileName,
	) {
		this._snapshot = signal(snapshot);
		this._formatResult = computed(lastResult => this.parse(pipeline, lastResult));
		this.ir = useIR(
			ts,
			pipeline,
			fileName,
			this._snapshot,
			() => this._formatResult()?.result,
		);
		this.analysis = createScriptAnalysis(ts, vueCompilerOptions, fileName, this.ir);
	}

	update(newSnapshot: SourceSnapshot) {
		this._snapshot(newSnapshot);
	}

	private parse(
		pipeline: IRPipeline,
		lastResult?: {
			snapshot: SourceSnapshot;
			result: VueFormatResult;
			format: VueFormat;
		},
	) {
		const snapshot = this.snapshot;

		if (lastResult?.format.update) {
			const change = snapshot.getChangeRange(lastResult.snapshot);
			if (change) {
				const newResult = lastResult.format.update(lastResult.result, {
					start: change.span.start,
					end: change.span.start + change.span.length,
					newText: snapshot.getText(change.span.start, change.span.start + change.newLength),
				});
				if (newResult) {
					return { snapshot, format: lastResult.format, result: newResult };
				}
			}
		}

		const content = snapshot.getText(0, snapshot.getLength());
		const parsed = pipeline.parse(this.fileName, content);
		if (parsed) {
			return { snapshot, ...parsed };
		}
	}
}
