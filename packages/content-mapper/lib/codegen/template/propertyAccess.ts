import type { VueCodeMarker } from '../../types';
import { mapped, type TsCode } from '../tsCode';
import { identifierRE } from '../writers';
import { generateStringLiteralKey } from '../writers/stringLiteralKey';
import type { TemplateCodegenOptions } from './index';

/** The access of a property whose name the template writes, like a tag name or a static slot name. */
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
