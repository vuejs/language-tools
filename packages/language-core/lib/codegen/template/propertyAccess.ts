import { shouldReportDiagnostics } from '@volar/language-core';
import type { Code, VueCodeInformation } from '../../types';
import { identifierRE } from '../utils';
import { generateStringLiteralKey } from '../utils/stringLiteralKey';

/** The access of a property whose name the template writes, like a tag name or a static slot name. */
export function* generatePropertyAccess(
	code: string,
	offset: number,
	features: VueCodeInformation,
): Generator<Code> {
	if (identifierRE.test(code)) {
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
