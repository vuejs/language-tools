import type * as vscode from 'vscode';

/**
 * The `js/ts.format.*` settings that the user set. The Vue language server puts them before the deprecated
 * `typescript.format.*` and `javascript.format.*`, which the defaults that VS Code adds to each section would hide.
 */
export function getUserFormatSettings(configuration: Pick<vscode.WorkspaceConfiguration, 'get' | 'inspect'>) {
	const result: Record<string, unknown> = {};
	for (const name of Object.keys(configuration.get<object>('js/ts.format') ?? {})) {
		const { defaultValue: _, defaultLanguageValue: __, ...userValues } = configuration.inspect(`js/ts.format.${name}`)
			?? { key: name };
		if (Object.entries(userValues).some(([key, value]) => key.endsWith('Value') && value !== undefined)) {
			result[name] = configuration.get(`js/ts.format.${name}`);
		}
	}
	return result;
}
