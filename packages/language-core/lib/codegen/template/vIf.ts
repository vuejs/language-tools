import * as CompilerDOM from '@vue/compiler-dom';
import { toString } from 'muggle-string';
import type * as ts from 'typescript';
import type { Code } from '../../types';
import { getNodeText } from '../../utils/shared';
import { codeFeatures } from '../codeFeatures';
import { getTypeScriptAST, newLine } from '../utils';
import { forEachDeclarations } from './bindingReferences';
import type { TemplateCodegenContext } from './context';
import type { TemplateCodegenOptions } from './index';
import { generateInterpolation } from './interpolation';
import { generateTemplateChild } from './templateChild';

export function* generateVIf(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.IfNode,
): Generator<Code> {
	const originalBlockConditionsLength = ctx.conditions.length;

	for (let i = 0; i < node.branches.length; i++) {
		const branch = node.branches[i]!;

		if (i === 0) {
			yield `if `;
		}
		else if (branch.condition) {
			yield `else if `;
		}
		else {
			yield `else `;
		}

		let addedBlockCondition = false;

		if (branch.condition?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
			const { content, loc } = branch.condition;
			const codes = [...generateInterpolation(
				options,
				ctx,
				options.template,
				codeFeatures.all,
				content,
				loc.start.offset,
				`(`,
				`)`,
				true,
			)];
			yield* codes;
			ctx.addCondition(toString(codes), ...analyzeCondition(options, ctx, content));
			addedBlockCondition = true;
			yield ` `;
		}

		yield `{${newLine}`;
		for (const child of branch.children) {
			yield* generateTemplateChild(options, ctx, child, i !== 0, true);
		}
		yield `}${newLine}`;

		if (addedBlockCondition) {
			const condition = ctx.conditions[ctx.conditions.length - 1]!;
			condition.text = `!${condition.text}`;
		}
	}

	ctx.conditions.length = originalBlockConditionsLength;
}

/**
 * Whether closures lose what the condition narrows, and the variables that its code reads by name.
 *
 * Closures keep the narrowing of `const` identifiers: the locals of the template and the setup consts. They do not
 * keep the narrowing of a property access, which is also how the other setup bindings and the context are read, like
 * `x.value` and `__VLS_ctx.x`.
 *
 * A scope within may declare one of the names again. A local of the expression itself, like the parameter of a
 * callback, is no such name: no code out of the expression reads it.
 */
function analyzeCondition(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	code: string,
): [replayed: boolean, names: string[]] {
	const ts = options.typescript;
	const outerScopes = [...ctx.scopes];
	const ast = getTypeScriptAST(ts, options.template, `(${code})`);
	const names: string[] = [];
	let replayed = false;

	const scope = ctx.scope();
	for (const { id, skipped } of forEachDeclarations(ts, ast, ast, ctx, scope, true)) {
		const name = getNodeText(ts, id, ast);
		if (skipped) {
			if (outerScopes.some(scope => scope.has(name))) {
				names.push(name);
			}
			continue;
		}
		replayed ||= !options.setupConsts.has(name);
		if (options.setupConsts.has(name) || options.setupRefs.has(name) || options.setupBindings.has(name)) {
			names.push(name);
		}
	}
	scope.end();

	const visit = (node: ts.Node): boolean =>
		ts.isPropertyAccessExpression(node)
		|| ts.isElementAccessExpression(node)
		|| !!ts.forEachChild(node, visit);
	replayed ||= !!ts.forEachChild(ast, visit);

	return [replayed, names];
}
