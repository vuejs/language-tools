import * as CompilerDOM from '@vue/compiler-dom';
import { camelize, isBuiltInDirective } from '@vue/shared';
import type { Code, VueCodeInformation } from '../../types';
import { getAssetKeys } from '../../utils/assetNames';
import { codeFeatures } from '../codeFeatures';
import { names } from '../names';
import { asType, endOfLine, identifierRE, newLine } from '../utils';
import { Boundary } from '../utils/boundary';
import { generateCamelized } from '../utils/camelized';
import { generateStringLiteralKey, toStringLiteral } from '../utils/stringLiteral';
import type { TemplateCodegenContext } from './context';
import { generatePropExp } from './elementProps';
import type { TemplateCodegenOptions } from './index';
import { generateIdentifier as generateBindingIdentifier, generateInterpolation } from './interpolation';
import { generateObjectProperty } from './objectProperty';

export function* generateElementDirectives(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	node: CompilerDOM.ElementNode,
): Generator<Code> {
	for (const prop of node.props) {
		if (
			prop.type !== CompilerDOM.NodeTypes.DIRECTIVE
			|| prop.name === 'slot'
			|| prop.name === 'on'
			|| prop.name === 'model'
			|| prop.name === 'bind'
		) {
			continue;
		}
		if (options.isVapor && !isBuiltInDirective(prop.name)) {
			const boundary = yield* Boundary.start(
				'template',
				prop.loc.start.offset,
				prop.loc.end.offset,
				codeFeatures.verification,
			);
			// Vapor custom directives receive value and argument getters instead of a VDOM binding object.
			yield* generateIdentifier(options, ctx, prop);
			yield `(${names.nonNull}(null), `;
			yield* generateValue(options, ctx, prop, false);
			yield* generateArg(options, ctx, prop, false);
			yield* generateModifiers(prop, 'modifiers', false);
			yield `)`;
			yield boundary.end();
			yield endOfLine;
		}
		else {
			const hookVar = ctx.getInternalVariable();
			yield `const ${hookVar} = ${names.asFunctionalDirective}(`;
			yield* generateIdentifier(options, ctx, prop);
			yield `, ${
				asType(`import('${options.vueCompilerOptions.lib}').ObjectDirective`, options.scriptLang)
			})${endOfLine}`;
			const boundary = yield* Boundary.start(
				'template',
				prop.loc.start.offset,
				prop.loc.end.offset,
				codeFeatures.verification,
			);
			yield `${hookVar}(${names.nonNull}(null), { ...${names.directiveBindingRestFields}, `;
			yield* generateArg(options, ctx, prop);
			yield* generateModifiers(prop);
			yield* generateValue(options, ctx, prop);
			// Vue invokes hooks with all four arguments regardless of the declared
			// arity; the trailing args are sized to the hook's own params, so generic
			// and overloaded hooks are checked without rebuilding their signatures.
			yield `},${newLine}...${names.directiveHookArgsRest}(${hookVar}))`;
			yield boundary.end();
			yield endOfLine;
		}
	}
}

function* generateIdentifier(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	prop: CompilerDOM.DirectiveNode,
): Generator<Code> {
	const rawName = 'v-' + prop.name;
	const name = camelize(rawName);
	const startOffset = prop.loc.start.offset;
	const endOffset = startOffset + rawName.length;
	const builtIn = isBuiltInDirective(prop.name);
	const features: VueCodeInformation = {
		...codeFeatures.withoutHighlightAndCompletion,
		verification: options.vueCompilerOptions.checkUnknownDirectives && !builtIn,
		// A rename writes the new name of the binding or key as it is typed, which is not a directive in
		// the template (`vFoo` for `v-foo`); the template use is left to the user instead.
		navigation: { shouldRename: () => false },
	};
	const nameCodes = generateCamelized(rawName, 'template', startOffset, features);
	const local = options.localDirectives.has(name);
	const optionKey = builtIn || local ? undefined : resolveOptionKey(options, ctx, prop.name, name);
	// Like `@vue/compiler-sfc`, a directive refers to the setup binding of its name; reading the binding
	// like a template expression does links the directive to it.
	if (local) {
		yield* generateBindingIdentifier(options, ctx, nameCodes, name, 'template', startOffset, endOffset);
	}
	// A directive that resolves to a key the `directives` option lists is read by that key: a type that renames the
	// keys into the names of the template would be a key-remapping mapped type, whose properties TypeScript links
	// to no declaration, so references and definitions would not link the directive to its key.
	else if (optionKey !== undefined) {
		const boundary = yield* Boundary.start('template', startOffset, endOffset, codeFeatures.verification);
		yield names.directivesOption;
		const quoted = !identifierRE.test(optionKey);
		yield quoted ? `[` : `.`;
		const key = yield* Boundary.start('template', startOffset, endOffset, features);
		yield quoted ? JSON.stringify(optionKey) : optionKey;
		yield key.end();
		if (quoted) {
			yield `]`;
		}
		yield boundary.end();
	}
	else {
		const boundary = yield* Boundary.start('template', startOffset, endOffset, codeFeatures.verification);
		yield names.directives;
		if (identifierRE.test(name)) {
			yield `.`;
			yield* nameCodes;
		}
		else {
			yield `[`;
			const key = yield* Boundary.start('template', startOffset, endOffset, features);
			yield toStringLiteral(name);
			yield key.end();
			yield `]`;
		}
		yield boundary.end();
	}
	if (!builtIn && identifierRE.test(name)) {
		ctx.accessVariable('template', name, startOffset, false, rawName);
	}
}

/**
 * The key of the `directives` option that the template directive `v-<name>` resolves to, when the syntax of the
 * option lists it. When a key searched before it may be one of the keys the syntax does not show, the directive is
 * left to the type of the option, from the searched keys.
 */
function resolveOptionKey(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	name: string,
	directiveName: string,
): string | undefined {
	const option = options.directivesOptionKeys;
	if (!option) {
		return;
	}
	const searched = getAssetKeys(name);
	for (const key of searched) {
		if (option.keys.has(key)) {
			return key;
		}
		if (!option.complete) {
			ctx.unlistedDirectives.set(directiveName, searched);
			return;
		}
	}
}

function* generateArg(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	prop: CompilerDOM.DirectiveNode,
	asBindingProperty = true,
): Generator<Code> {
	const { arg } = prop;
	if (arg?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		const startOffset = arg.loc.start.offset + arg.loc.source.indexOf(arg.content);
		const getter = asBindingProperty ? undefined : yield* Boundary.start(
			'template',
			startOffset,
			startOffset + arg.content.length,
			codeFeatures.verification,
		);
		if (asBindingProperty) {
			const boundary = yield* Boundary.start(
				'template',
				startOffset,
				startOffset + arg.content.length,
				codeFeatures.verification,
			);
			yield `arg`;
			yield boundary.end();
			yield `: `;
		}
		else {
			yield `() => `;
		}
		if (arg.isStatic) {
			yield* generateStringLiteralKey(
				arg.content,
				startOffset,
				codeFeatures.all,
			);
		}
		else {
			yield* generateInterpolation(
				options,
				ctx,
				options.template,
				codeFeatures.all,
				arg.content,
				startOffset,
				`(`,
				`)`,
			);
		}
		if (getter) {
			yield getter.end();
		}
		yield `, `;
	}
	else if (!asBindingProperty) {
		yield `undefined, `;
	}
}

export function* generateModifiers(
	prop: CompilerDOM.DirectiveNode,
	propertyName: string = 'modifiers',
	asBindingProperty = true,
): Generator<Code> {
	const { modifiers } = prop;
	if (modifiers.length) {
		if (asBindingProperty) {
			const boundary = yield* Boundary.start(
				'template',
				modifiers[0]!.loc.start.offset - 1,
				modifiers.at(-1)!.loc.end.offset,
				codeFeatures.verification,
			);
			yield propertyName;
			yield boundary.end();
			yield `: `;
		}
		yield `{ `;
		for (const mod of modifiers) {
			// TypeScript 5.0 reports an unknown modifier on the whole property
			const boundary = yield* Boundary.start(
				'template',
				mod.loc.start.offset,
				mod.loc.end.offset,
				codeFeatures.verification,
			);
			yield* generateObjectProperty(
				mod.content,
				mod.loc.start.offset,
				codeFeatures.withoutHighlight,
			);
			yield `: true`;
			yield boundary.end();
			yield `, `;
		}
		yield `}, `;
	}
	else if (!asBindingProperty) {
		yield `undefined, `;
	}
}

function* generateValue(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	prop: CompilerDOM.DirectiveNode,
	asBindingProperty = true,
): Generator<Code> {
	const { exp } = prop;
	if (exp?.type === CompilerDOM.NodeTypes.SIMPLE_EXPRESSION) {
		const boundary = yield* Boundary.start(
			'template',
			exp.loc.start.offset,
			exp.loc.end.offset,
			codeFeatures.verification,
		);
		if (asBindingProperty) {
			yield `value`;
			yield boundary.end();
			yield `: `;
			yield* generatePropExp(options, ctx, prop, exp);
		}
		else {
			yield `() => `;
			yield* generatePropExp(options, ctx, prop, exp);
			yield boundary.end();
		}
		yield `, `;
	}
	else if (!asBindingProperty) {
		yield `undefined, `;
	}
}
