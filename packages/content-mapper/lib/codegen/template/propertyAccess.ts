import type { VueCodeMarker } from '../../types.js';
import { mapped, type TsCode } from '../tsCode.js';
import { identifierRE } from '../writers/index.js';
import { generateStringLiteralKey } from '../writers/stringLiteralKey.js';
import type { TemplateCodegenOptions } from './index.js';

/** The access of a property whose name the template writes, like a tag name. */
export function* generatePropertyAccess(
	options: TemplateCodegenOptions,
	code: string,
	offset: number,
	features: VueCodeMarker,
): Generator<TsCode> {
	if (identifierRE.test(code)) {
		yield `.`;
		yield mapped(code, options.template, offset, features);
	}
	else {
		yield `[`;
		yield* generateStringLiteralKey(code, options.template, offset, features);
		yield `]`;
	}
}
