/// <reference types="@volar/typescript" />

import { toGeneratedOffset } from '@volar/typescript/lib/node/transform';
import { isCompletionEnabled, type Language, type SourceScript, type VueVirtualCode } from '@vue/language-core';
import type * as ts from 'typescript';
import { forEachTouchingNode, getTemplateBindingRead } from './utils';

export function isRefAtPosition(
	ts: typeof import('typescript'),
	language: Language,
	program: ts.Program,
	sourceScript: SourceScript<string>,
	virtualCode: VueVirtualCode,
	position: number,
): boolean {
	const serviceScript = sourceScript.generated!.languagePlugin.typescript?.getServiceScript(virtualCode);
	if (!serviceScript) {
		return false;
	}

	const position2 = toGeneratedOffset(
		language,
		serviceScript,
		sourceScript,
		sourceScript,
		position,
		isCompletionEnabled,
	);
	if (!position2) {
		return false;
	}

	const sourceFile = program.getSourceFile(virtualCode.fileName);
	if (!sourceFile) {
		return false;
	}

	let node: ts.Identifier | undefined;
	for (const child of forEachTouchingNode(ts, sourceFile, position2)) {
		if (ts.isIdentifier(child)) {
			node = child;
			break;
		}
	}
	if (!node) {
		return false;
	}

	const checker = program.getTypeChecker();
	// in the template, the value read is that of the generated read of the binding, not the binding
	const type = checker.getTypeAtLocation(getTemplateBindingRead(ts, node) ?? node);
	const props = type.getProperties();

	return props.some(prop =>
		prop.declarations?.some(decl =>
			ts.isPropertySignature(decl)
			&& ts.isComputedPropertyName(decl.name)
			&& ts.isIdentifier(decl.name.expression)
			&& decl.name.expression.text === 'RefSymbol'
		)
	);
}
