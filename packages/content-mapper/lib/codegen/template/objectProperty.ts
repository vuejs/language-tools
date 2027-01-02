import type * as CompilerDOM from '@vue/compiler-dom';
import { camelize } from '@vue/shared';
import { scriptFeatures } from '../../mappings/features.js';
import { getDynamicArgExpression, getDynamicArgKey } from '../../template/elements.js';
import type { VueCodeMarker } from '../../types.js';
import { names } from '../names.js';
import { Boundary, mapped, type TsCode } from '../tsCode.js';
import { generateCamelized } from '../writers/camelized.js';
import { identifierRE } from '../writers/index.js';
import { generatePropertyKey, generateStringLiteral } from '../writers/stringLiteral.js';
import type { TemplateCodegenContext } from './context.js';
import type { TemplateCodegenOptions } from './index.js';
import { generateInterpolation } from './interpolation.js';

/** The key of a property whose name the template writes, like an attribute, a static argument or a modifier. */
export function* generateObjectProperty(
	options: TemplateCodegenOptions,
	code: string,
	offset: number,
	features: VueCodeMarker,
	shouldCamelize = false,
): Generator<TsCode> {
	if (shouldCamelize) {
		if (identifierRE.test(camelize(code))) {
			yield* generateCamelized(code, options.template, offset, features);
		}
		else {
			const boundary = yield* Boundary.start(options.template, offset, offset + code.length, features);
			yield* generateStringLiteral(generateCamelized(code, options.template, offset));
			yield boundary.end();
		}
	}
	else {
		yield* generatePropertyKey(code, options.template, offset, features);
	}
}

/**
 * The computed key of a property named by a dynamic argument, like `:[name]` or `#[name]`. The argument is an
 * expression of the template, whatever the directive: it maps with the features of script code, as the expression of
 * its value does, not with those of the name of a property.
 */
export function* generateDynamicObjectProperty(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	arg: CompilerDOM.SimpleExpressionNode,
	shouldBeConstant = false,
	// the type of the names of `dataAttributes`, which the key does not name a prop by
	dataAttributes?: string,
): Generator<TsCode> {
	const [key, closer] = getDynamicArgKey(arg);
	if (dataAttributes) {
		// The key that an object of it has, which a name of `dataAttributes` gives none of. The expression is the computed
		// key of that object, as it is without the names; the brackets of the key map to the argument, which a diagnostic
		// of the key is reported at.
		yield mapped(`[`, options.template, arg.loc.start.offset, { features: 0 });
		yield `${names.attributeKey}(${dataAttributes}, { `;
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: scriptFeatures },
			key,
			arg.loc.start.offset,
			undefined,
			closer,
		);
		yield `: 0 })`;
		yield mapped(`]`, options.template, arg.loc.end.offset - 1, { features: 0 });
	}
	else if (shouldBeConstant) {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: scriptFeatures },
			getDynamicArgExpression(arg),
			arg.loc.start.offset + 1,
			`[${names.tryAsConstant}((`,
			`))]`,
		);
	}
	else {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			{ features: scriptFeatures },
			key,
			arg.loc.start.offset,
			undefined,
			closer,
		);
	}
}
