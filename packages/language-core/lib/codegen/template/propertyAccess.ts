import { shouldReportDiagnostics } from '@volar/language-core';
import type { Code, VueCodeInformation } from '../../types';
import { identifierRE } from '../utils';
import { generateStringLiteralKey } from '../utils/stringLiteralKey';
import type { TemplateCodegenContext } from './context';
import type { TemplateCodegenOptions } from './index';
import { generateInterpolation } from './interpolation';

export function* generatePropertyAccess(
	options: TemplateCodegenOptions,
	ctx: TemplateCodegenContext,
	code: string,
	offset: number,
	features: VueCodeInformation,
): Generator<Code> {
	if (code.startsWith('[') && code.endsWith(']')) {
		yield* generateInterpolation(
			options,
			ctx,
			options.template,
			features,
			code,
			offset,
		);
	}
	else if (identifierRE.test(code)) {
		// the dot makes TypeScript check that the name exists; the source writes a name, not a property access, so
		// the error about how a property from an index signature must be accessed (TS4111) is not about the source
		yield `.`;
		yield [code, 'template', offset, {
			...features,
			verification: features.verification && {
				shouldReport: (source, errorCode) =>
					String(errorCode) !== '4111' && shouldReportDiagnostics(features, source, errorCode),
			},
		}];
	}
	else {
		yield `[`;
		yield* generateStringLiteralKey(code, offset, features);
		yield `]`;
	}
}
