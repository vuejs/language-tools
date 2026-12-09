import type * as CompilerDOM from '@vue/compiler-dom';
import { camelize } from '@vue/shared';
import { getDynamicArgExpression } from '../../template/elements';
import type { VueCodeMarker } from '../../types';
import { names } from '../names';
import { Boundary, type TsCode } from '../tsCode';
import { identifierRE } from '../writers';
import { generateCamelized } from '../writers/camelized';
import { generatePropertyKey } from '../writers/stringLiteralKey';
import type { TemplateCodegenContext } from './context';
import type { TemplateCodegenOptions } from './index';
import { generateInterpolation } from './interpolation';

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
			yield `'`;
			yield* generateCamelized(code, options.template, offset);
			yield `'`;
			yield boundary.end();
		}
	}
	else {
		yield* generatePropertyKey(code, options.template, offset, features);
	}
}

/** The computed key of a property named by a dynamic argument, like `:[name]` or `#[name]`. */
export function* generateDynamicObjectProperty(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	arg: CompilerDOM.SimpleExpressionNode,
	features: VueCodeMarker,
	shouldBeConstant = false,
): Generator<TsCode> {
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
