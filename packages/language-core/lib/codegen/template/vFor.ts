import * as CompilerDOM from '@vue/compiler-dom';
import { decodeHTMLAttribute } from 'entities/decode';
import type { Code } from '../../types';
import { collectBindingNames } from '../../utils/collectBindings';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { asType, endOfLine, getTypeScriptAST, identifierRE, newLine } from '../utils';
import { useDecodedText } from '../utils/decodedText';
import type { TemplateCodegenContext } from './context';
import type { TemplateCodegenOptions } from './index';
import { generateInterpolation } from './interpolation';
import { generateTemplateChild } from './templateChild';

export function* generateVFor(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ForNode,
): Generator<Code> {
	const { source } = node.parseResult;
	const { leftExpressionRange, leftExpressionText } = parseVForNode(node);
	const scope = ctx.scope();
	let bindingNames: string[] = [];

	if (leftExpressionRange && leftExpressionText) {
		const collectAst = getTypeScriptAST(options.typescript, options.template, `const [${leftExpressionText}]`);
		bindingNames = collectBindingNames(options.typescript, collectAst);
	}

	// Evaluate the source before the loop bindings enter scope (`v-for="x in x"` reads the outer `x`);
	// destructuring defaults and computed keys (`{ [k]: a, b = a }`) are interpolated after the declaration
	// to see the sibling aliases.
	let sourceAlias: string | undefined;
	const getSelfSlots = ctx.trackSelfSlots();
	if (source.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		sourceAlias = ctx.getInternalVariable();
		// tryAsConstant keeps inline literal sources from widening to `number[]` (#6067).
		yield `const ${sourceAlias} = ${names.tryAsConstant}(`;
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			codeFeatures.all,
			source.content,
			source.loc.start.offset,
			`(`,
			`)`,
		);
		yield `)`;
		yield endOfLine;
	}

	scope.declare(...bindingNames);
	scope.selfSlots = getSelfSlots();

	yield `for (`;
	if (leftExpressionRange && leftExpressionText) {
		if (identifierRE.test(leftExpressionText)) {
			const { generateWholeText } = useDecodedText(options.template, leftExpressionText, leftExpressionRange.start);
			yield `const [`;
			yield* generateWholeText(codeFeatures.all);
			yield `]`;
		}
		else {
			yield* generateInterpolation(
				options,
				ctx,
				options.template,
				codeFeatures.all,
				leftExpressionText,
				leftExpressionRange.start,
				`const [`,
				`]`,
			);
		}
	}
	else {
		yield `const []`;
	}
	yield ` of `;
	if (sourceAlias !== undefined) {
		yield `${names.vFor}(${names.nonNull}(`;
		yield sourceAlias;
		yield `))`; // #3102
	}
	else {
		yield asType('any', options.scriptLang);
	}
	yield `) {${newLine}`;

	const { inVFor } = ctx;
	ctx.inVFor = true;
	for (const child of node.children) {
		yield* generateTemplateChild(options, ctx, child, false, true);
	}
	ctx.inVFor = inVFor;

	yield* scope.end();
	yield `}${newLine}`;
}

export function parseVForNode(node: CompilerDOM.ForNode) {
	const { value, key, index } = node.parseResult;
	const leftExpressionRange = (value || key || index)
		? {
			start: (value ?? key ?? index)!.loc.start.offset,
			end: (index ?? key ?? value)!.loc.end.offset,
		}
		: undefined;
	const leftExpressionText = leftExpressionRange
		? decodeHTMLAttribute(node.loc.source.slice(
			leftExpressionRange.start - node.loc.start.offset,
			leftExpressionRange.end - node.loc.start.offset,
		))
		: undefined;
	return {
		leftExpressionRange,
		leftExpressionText,
	};
}
