import type * as CompilerDOM from '@vue/compiler-dom';
import { camelize } from '@vue/shared';
import type { Code, VueCodeInformation } from '../../types';
import { names } from '../names';
import { identifierRE } from '../utils';
import { Boundary } from '../utils/boundary';
import { generateCamelized } from '../utils/camelized';
import { generateStringLiteral, generateStringLiteralKey } from '../utils/stringLiteral';
import type { TemplateCodegenContext } from './context';
import type { TemplateCodegenOptions } from './index';
import { generateInterpolation } from './interpolation';

/** The key of a property whose name the template writes, like an attribute, a static argument or a modifier. */
export function* generateObjectProperty(
	code: string,
	offset: number,
	features: VueCodeInformation,
	shouldCamelize = false,
): Generator<Code> {
	if (shouldCamelize) {
		if (identifierRE.test(camelize(code))) {
			yield* generateCamelized(code, 'template', offset, features);
		}
		else {
			const boundary = yield* Boundary.start('template', offset, offset + code.length, features);
			yield* generateStringLiteral(generateCamelized(code, 'template', offset, boundary.features));
			yield boundary.end();
		}
	}
	else {
		if (identifierRE.test(code)) {
			yield [code, 'template', offset, features];
		}
		else {
			yield* generateStringLiteralKey(code, offset, features);
		}
	}
}

/** The computed key of a property named by a dynamic argument, like `:[name]` or `#[name]`. */
export function* generateDynamicObjectProperty(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	arg: CompilerDOM.SimpleExpressionNode,
	features: VueCodeInformation,
	shouldBeConstant = false,
): Generator<Code> {
	if (shouldBeConstant) {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			features,
			getDynamicArgExpression(arg),
			arg.loc.start.offset + 1,
			`[${names.tryAsConstant}(`,
			`)]`,
		);
	}
	else {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			features,
			`[${getDynamicArgExpression(arg)}]`,
			arg.loc.start.offset,
		);
	}
}

/**
 * The expression of a dynamic argument like `:[name]`, at the offset after its `[`. It is read from the source as the
 * parser reads it, from inside the brackets, a closing one missing too, as while it is typed: the transforms rewrite
 * `content` (`v-bind` appends `|| ""`).
 */
export function getDynamicArgExpression(arg: CompilerDOM.SimpleExpressionNode) {
	return arg.loc.source.slice(1, -1);
}
