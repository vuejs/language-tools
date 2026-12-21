import {
	describeLegacyVModelPropName,
	mapperOptionParsers,
	OptionDiagnosticCode,
	parseOptions,
	vueOptionParsers,
} from '../options/parseOptions.js';
import type { OptionDiagnostic } from '../protocol.js';

export { OptionDiagnosticCode } from '../options/parseOptions.js';

/** The code of the diagnostic of a file whose code generation failed, beside the codes of the options. */
export const failedGenerationCode = 6;

/** The code of the diagnostic of each file of a project from which no TS 7.1 resolves. */
export const missingTypeScriptCode = 7;

/** Options removed in v4, reported with a migration hint instead of a plain unknown-option message. */
const removedOptions: Record<string, string> = {
	strictTemplates:
		`Template checking now follows the TypeScript settings for the script's language, so this option has no equivalent.`,
	strictVModel: `\`v-model\` is always checked strictly, so this option has no equivalent.`,
	checkRequiredFallthroughAttributes:
		`A prop that the root of a component requires, and that the component neither passes it nor declares, is always required of whoever uses the component, so this option has no equivalent.`,
	checkUnknownComponents:
		`Unknown components are always reported; declare them in the \`GlobalComponents\` interface instead.`,
	checkUnknownDirectives:
		`Unknown directives are always reported; declare them in the \`GlobalDirectives\` interface instead.`,
	checkUnknownEvents: `Unknown events are always reported, so this option has no equivalent.`,
	checkUnknownProps: `Unknown props are always reported, so this option has no equivalent.`,
	extensions: `Set \`extensions\` on the \`contentMappers\` entry instead.`,
	fallthroughAttributes:
		`The attributes that a component does not declare always fall through as in Vue and are checked against what receives them, so this option has no equivalent.`,
	htmlAttributes:
		`An attribute matches a declared prop in either form (\`aria-label\` or \`ariaLabel\`), and one that a component does not declare is checked against what receives it. To accept names that nothing declares, list them in \`dataAttributes\`.`,
	skipTemplateCodegen: `The template is always generated and type-checked, so this option has no equivalent.`,
	resolveStyleImports:
		`Vue no longer reads CSS imports; \`<style module src>\` is always typed by importing its \`src\`, and CSS files are typed by CSS content mappers or declarations.`,
};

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

function describeUnknownOption(key: string, value: unknown): Omit<OptionDiagnostic, 'path'> {
	if (key === 'vueCompilerOptions') {
		return {
			messageText:
				`Options are flattened in v4: pass them directly under the mapper's \`options\` instead of nesting them in \`vueCompilerOptions\`.`,
			code: OptionDiagnosticCode.UnknownOption,
		};
	}
	if (key === 'experimentalModelPropName') {
		return {
			messageText: `Option '${key}' was removed in v4. Use \`vModelPropName\`, which maps each tag to the prop `
				+ `its \`v-model\` binds or \`false\` for none: ${describeLegacyVModelPropName(value)}`,
			code: OptionDiagnosticCode.RemovedOption,
		};
	}
	if (Object.hasOwn(removedOptions, key)) {
		return {
			messageText: `Option '${key}' was removed in v4. ${removedOptions[key]}`,
			code: OptionDiagnosticCode.RemovedOption,
		};
	}
	return {
		messageText: `Unknown option '${key}'.`,
		code: OptionDiagnosticCode.UnknownOption,
	};
}
