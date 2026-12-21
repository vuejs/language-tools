import { describeUnknownOption, mapperOptionParsers, parseOptions, vueOptionParsers } from '../options/parseOptions.js';
import type { OptionDiagnostic } from '../protocol.js';

export { OptionDiagnosticCode } from '../options/parseOptions.js';

/** The code of the diagnostic of a file whose code generation failed, beside the codes of the options. */
export const failedGenerationCode = 6;

/** The code of the diagnostic of each file of a project from which no TS 7.1 resolves. */
export const missingTypeScriptCode = 7;

/**
 * Validates the mapper entry's `options` object and returns diagnostics for what of it the mapper does not take, which
 * has no effect. Paths are relative to that object, matching the host's `optionDiagnostics` contract.
 */
export function toOptionDiagnostics(options: Record<string, unknown> | undefined): OptionDiagnostic[] {
	const diagnostics: OptionDiagnostic[] = [];
	parseOptions(
		{ ...vueOptionParsers, ...mapperOptionParsers },
		options,
		(path, messageText, code) => diagnostics.push({ path, messageText, code }),
		(key, value) => diagnostics.push({ path: [key], ...describeUnknownOption(key, value) }),
	);
	return diagnostics;
}
