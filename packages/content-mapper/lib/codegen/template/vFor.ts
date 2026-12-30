import * as CompilerDOM from '@vue/compiler-dom';
import { scriptFeatures } from '../../mappings/features.js';
import { DecodedOffsets, mapDecoded } from '../../template/characterReferences.js';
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
	const memberEnds: TemplateCode[] = [];
	yield memberEnds;

	yield `const [`;
	if (aliases) {
		// the aliases are the code of the template, with the defaults in it as expressions of the template
		const { text, defaultInitializerRanges } = aliases;
		const offsets = new DecodedOffsets(aliases.runs, node.loc.start.offset + aliases.start);
		const { template } = options;
		const data = { features: scriptFeatures };
		let end = 0;
		for (const [defaultStart, defaultEnd] of defaultInitializerRanges) {
			yield* mapDecoded(offsets, text, template, end, defaultStart, data);
			yield* generateInterpolation(
				options,
				ctx,
				template,
				data,
				text.slice(defaultStart, defaultEnd),
				offsets.toSource(defaultStart),
			);
			end = defaultEnd;
		}
		yield* mapDecoded(offsets, text, template, end, text.length, data);
	}
	yield `] = ${names.vForItem}${endOfLine}`;

	for (const child of node.children) {
		yield generateTemplateChild(options, ctx, child, false, true);
	}

	const { ends, starts } = ctx.exitBlockScope();
	memberEnds.push(...ends);
	yield* starts;
	yield `}${newLine}`;
}
