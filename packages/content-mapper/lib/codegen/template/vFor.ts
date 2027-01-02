import * as CompilerDOM from '@vue/compiler-dom';
import { scriptFeatures } from '../../mappings/features.js';
import { vForAliasesPrefix, vForAliasesSuffix } from '../../template/templateExpressions.js';
import { names } from '../names.js';
import { asType, endOfLine, newLine } from '../writers/index.js';
import type { TemplateCode, TemplateCodegenContext } from './context.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateInterpolation } from './interpolation.js';
import { generateTemplateChild } from './templateChild.js';

export function* generateVFor(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ForNode,
): Generator<TemplateCode> {
	const { source } = node.parseResult;
	const aliases = options.facts.vForAliases.get(node);

	// Evaluate the source before the loop bindings enter scope (`v-for="x in x"` reads the outer `x`);
	// destructuring defaults and computed keys (`{ a, [a]: b = a }`) are interpolated after the declaration to see
	// the sibling aliases.
	let sourceAlias: string | undefined;
	if (source.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		sourceAlias = ctx.getInternalVariable();
		// tryAsConstant keeps inline literal sources from widening to `number[]` (#6067).
		yield `const ${sourceAlias} = ${names.tryAsConstant}(`;
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: scriptFeatures },
			source.content,
			source.loc.start.offset,
			`(`,
			`))${endOfLine}`,
		);
	}

	ctx.enterBlockScope(node);

	// The aliases are declared in the block: their defaults and computed keys reference members of the block scope,
	// which go before them.
	yield `for (const ${names.vForItem} of `;
	if (sourceAlias !== undefined) {
		yield `${names.vFor}(${names.nonNull}(`;
		yield sourceAlias;
		yield `))`; // #3102
	}
	else {
		yield asType('any', options.scriptLang);
	}
	yield `) {${newLine}`;
	const members: TemplateCode[] = [];
	yield members;

	if (aliases) {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: scriptFeatures },
			aliases.text,
			node.loc.start.offset + aliases.start,
			vForAliasesPrefix,
			vForAliasesSuffix,
		);
	}
	else {
		yield vForAliasesPrefix + vForAliasesSuffix;
	}
	yield ` = ${names.vForItem}${endOfLine}`;

	for (const child of node.children) {
		yield generateTemplateChild(options, ctx, child, false, true);
	}

	members.push(...ctx.exitBlockScope());
	yield `}${newLine}`;
}
