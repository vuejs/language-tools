import type * as CompilerDOM from '@vue/compiler-dom';
import { completionFeatures, navigationFeatures } from '../../mappings/features.js';
import { SpanMapFeature, type SpanMapKind } from '../../protocol.js';
import { hasManyStringForms } from '../../style/cssNames.js';
import { forEachStyleScopedClassReference } from '../../style/scopedClassReferences.js';
import type { TemplateScope } from '../../template/templateScope.js';
import type { IRBlock, TypeScript } from '../../types.js';
import { names } from '../names.js';
import { Boundary, mapped, synthesizedIgnore, type TsCode } from '../tsCode.js';
import { endOfLine } from '../writers/index.js';
import { generateStringLiteral } from '../writers/stringLiteral.js';

export function* generateStyleScopedClassReferences(
	ts: TypeScript,
	template: IRBlock,
	templateScope: TemplateScope,
	node: CompilerDOM.ElementNode,
): Generator<TsCode> {
	for (
		const [className, offset, fullStart, kind, isIdentifier] of forEachStyleScopedClassReference(
			ts,
			templateScope,
			node,
		)
	) {
		if (className) {
			yield* generateStyleScopedClassReference(template, className, offset, fullStart, kind, isIdentifier);
		}
	}
}

export function* generateStyleScopedClassReference(
	block: IRBlock,
	className: string,
	offset: number,
	fullStart = offset,
	kind?: SpanMapKind,
	isIdentifier = false,
): Generator<TsCode> {
	yield `/** @type {typeof ${names.StyleScopedClasses}[`;
	// at the reference, as all else here: the code of an element that moved is the same but for its place
	const ignore = yield* Boundary.start(block, fullStart, fullStart, synthesizedIgnore);
	if (isIdentifier) {
		// without completion, which would write a name that needs quotes as it is
		yield `'`;
		yield mapped(className, block, offset, { features: navigationFeatures, kind });
		yield `'`;
	}
	else {
		const features = navigationFeatures | completionFeatures;
		const boundary = yield* Boundary.start(
			block,
			fullStart,
			offset + className.length,
			{ features: hasManyStringForms(className) ? features & ~SpanMapFeature.Rename : features, kind },
		);
		yield* generateStringLiteral([mapped(className, block, offset, undefined)]);
		yield boundary.end();
	}
	yield ignore.end();
	yield `]} */${endOfLine}`;
}
