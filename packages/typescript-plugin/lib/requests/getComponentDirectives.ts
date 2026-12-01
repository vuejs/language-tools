import { names } from '@vue/language-core';
import { getAssetName } from '@vue/language-core/lib/utils/assetNames';
import { camelize } from '@vue/shared';
import type * as ts from 'typescript';
import { getVariableType } from './utils';

const directiveRE = /^v[A-Z]/;

export function getComponentDirectives(
	ts: typeof import('typescript'),
	program: ts.Program,
	fileName: string,
): string[] {
	const sourceFile = program.getSourceFile(fileName);
	if (!sourceFile) {
		return [];
	}

	const checker = program.getTypeChecker();
	const directives = getVariableType(ts, checker, sourceFile, names.directives);
	if (!directives) {
		return [];
	}
	// The template reads the keys of the `directives` option directly, so they are offered by a name that resolves them.
	const option = getVariableType(ts, checker, sourceFile, names.directivesOption);

	return [
		...new Set([
			...directives.type.getProperties().map(({ name }) => name),
			...option?.type.getProperties().map(({ name }) => camelize('v-' + getAssetName(name))) ?? [],
		]),
	].filter(name => directiveRE.test(name));
}
