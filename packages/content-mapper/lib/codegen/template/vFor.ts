import * as CompilerDOM from '@vue/compiler-dom';
import { createSourceRewrite } from 'muggle-string';
import { scriptFeatures } from '../../mappings/features.js';
import type { CodeSource } from '../../types.js';
import { names } from '../names.js';
import type { TsCode, TsCodeData } from '../tsCode.js';
import { asType, endOfLine, newLine } from '../writers/index.js';
import { CodeSlot, type TemplateCode, type TemplateCodegenContext } from './context.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateInterpolation } from './interpolation.js';
import { generateTemplateChild } from './templateChild.js';

export function* generateVFor(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ForNode,
): Generator<TemplateCode> {
	const { source } = node.parseResult;
	const aliases = options.templateScope.vForAliases.get(node);

	// Evaluate the source before the loop bindings enter scope (`v-for="x in x"` reads the outer `x`);
	// destructuring defaults (`{ a, b = a }`) are interpolated after the declaration to see the sibling aliases.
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

	// The aliases are declared in the block: their defaults reference members of the block scope, whose ends go
	// before them.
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
	const memberEnds = new CodeSlot();
	yield memberEnds;

	yield `const [`;
	if (aliases) {
		// the aliases are the text of the template, with the defaults in it as expressions of the template
		const rewrite = createSourceRewrite<CodeSource, { data: TsCodeData }>(options.template);
		for (const [start, end] of aliases.defaultInitializerRanges) {
			rewrite.replace(aliases.start + start, aliases.start + end, [
				...generateInterpolation(
					options,
					ctx,
					options.template,
					{ features: scriptFeatures },
					aliases.text.slice(start, end),
					aliases.start + start,
				),
			]);
		}
		const codes: TsCode[] = [];
		rewrite.render(
			aliases.start,
			aliases.start + aliases.text.length,
			piece => codes.push(piece),
			{ data: { features: scriptFeatures } },
		);
		yield* codes;
	}
	yield `] = ${names.vForItem}${endOfLine}`;

	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child, false, true);
	}

	const { ends, starts } = ctx.exitBlockScope();
	ctx.fillCodeSlot(memberEnds, ends);
	yield* starts;
	yield `}${newLine}`;
}
