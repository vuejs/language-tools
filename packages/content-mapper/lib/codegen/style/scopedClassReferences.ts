import type * as CompilerDOM from '@vue/compiler-dom';
import { completionFeatures, navigationFeatures } from '../../mappings/features';
import type { SpanMapKind } from '../../protocol';
import { forEachStyleScopedClassReference } from '../../style/scopedClassReferences';
import type { TemplateScope } from '../../template/templateScope';
import type { IRBlock, TypeScript } from '../../types';
import { names } from '../names';
import { Boundary, mapped, synthesizedIgnore, type TsCode } from '../tsCode';
import { endOfLine, typeAliasRef } from '../writers';
import { generateEscaped } from '../writers/escaped';

const classNameEscapeRE = /([\\'])/;

export function* generateStyleScopedClassReferences(
	ts: TypeScript,
	template: IRBlock,
	templateScope: TemplateScope,
	scriptLang: string,
	node: CompilerDOM.ElementNode,
): Generator<TsCode> {
	for (const [className, offset, fullStart, kind] of forEachStyleScopedClassReference(ts, templateScope, node)) {
		yield* generateStyleScopedClassReference(template, scriptLang, className, offset, fullStart, kind);
	}
}

export function* generateStyleScopedClassReference(
	block: IRBlock,
	scriptLang: string,
	className: string,
	offset: number,
	fullStart = offset,
	kind?: SpanMapKind,
): Generator<TsCode> {
	if (!className) {
		yield `/** @type {${typeAliasRef(names.StyleScopedClasses, scriptLang)}['`;
		yield mapped('', block, offset, { features: completionFeatures });
		yield `']} */${endOfLine}`;
		return;
	}

	yield `/** @type {${typeAliasRef(names.StyleScopedClasses, scriptLang)}[`;
	const ignore = yield* Boundary.start(block, 0, 0, synthesizedIgnore);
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
