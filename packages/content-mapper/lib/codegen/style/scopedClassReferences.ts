import type * as CompilerDOM from '@vue/compiler-dom';
import { completionFeatures, navigationFeatures } from '../../mappings/features.js';
import type { SpanMapKind } from '../../protocol.js';
import { forEachStyleScopedClassReference } from '../../style/scopedClassReferences.js';
import type { TemplateScope } from '../../template/templateScope.js';
import type { IRBlock, TypeScript } from '../../types.js';
import { names } from '../names.js';
import { Boundary, mapped, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { generateEscaped } from '../writers/escaped.js';
import { endOfLine } from '../writers/index.js';

const classNameEscapeRE = /([\\'])/;

export function* generateStyleScopedClassReferences(
	ts: TypeScript,
	template: IRBlock,
	templateScope: TemplateScope,
	node: CompilerDOM.ElementNode,
): Generator<TsCode> {
	for (const [className, offset, fullStart, kind] of forEachStyleScopedClassReference(ts, templateScope, node)) {
		yield* generateStyleScopedClassReference(template, className, offset, fullStart, kind);
	}
}

export function* generateStyleScopedClassReference(
	block: IRBlock,
	className: string,
	offset: number,
	fullStart = offset,
	kind?: SpanMapKind,
): Generator<TsCode> {
	if (!className) {
		yield `/** @type {typeof ${names.StyleScopedClasses}['`;
		yield mapped('', block, offset, { features: completionFeatures });
		yield `']} */${endOfLine}`;
		return;
	}

	yield `/** @type {typeof ${names.StyleScopedClasses}[`;
	// at the reference, as all else here: the code of an element that moved is the same but for its place
	const ignore = yield* Boundary.start(block, fullStart, fullStart, synthesizedIgnore);
	const boundary = yield* Boundary.start(
		block,
		fullStart,
		offset + className.length,
		{ features: navigationFeatures | completionFeatures, kind },
	);
	yield `'`;
	yield* generateEscaped(
		className,
		block,
		offset,
		classNameEscapeRE,
	);
	yield `'`;
	yield boundary.end();
	yield ignore.end();
	yield `]} */${endOfLine}`;
}
