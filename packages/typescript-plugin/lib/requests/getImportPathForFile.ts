import type * as ts from 'typescript';

/** The path by which `fileName` imports, or else can import, `incomingFileName`. */
export function getImportPathForFile(
	ts: typeof import('typescript'),
	languageServiceHost: ts.LanguageServiceHost,
	program: ts.Program,
	fileName: string,
	incomingFileName: string,
	preferences: ts.UserPreferences,
): string | undefined {
	const incomingFile = program.getSourceFile(incomingFileName);
	const sourceFile = program.getSourceFile(fileName);
	if (!sourceFile || !incomingFile) {
		return;
	}

	const checker = program.getTypeChecker();
	const incomingModule = checker.getSymbolAtLocation(incomingFile);
	for (const statement of sourceFile.statements) {
		if (
			ts.isImportDeclaration(statement)
			&& ts.isStringLiteral(statement.moduleSpecifier)
			&& incomingModule
			&& checker.getSymbolAtLocation(statement.moduleSpecifier) === incomingModule
		) {
			return statement.moduleSpecifier.text;
		}
	}

	const getModuleSpecifiersWithCacheInfo: (
		moduleSymbol: ts.Symbol,
		checker: ts.TypeChecker,
		compilerOptions: ts.CompilerOptions,
		importingSourceFile: ts.SourceFile,
		host: any,
		userPreferences: ts.UserPreferences,
		options?: {},
	) => {
		moduleSpecifiers: readonly string[];
		computedWithoutCache: boolean;
	} = (ts as any).moduleSpecifiers.getModuleSpecifiersWithCacheInfo;
	const resolutionHost = (ts as any).createModuleSpecifierResolutionHost(program, languageServiceHost);
	const { moduleSpecifiers } = getModuleSpecifiersWithCacheInfo(
		(incomingFile as any).symbol,
		checker,
		languageServiceHost.getCompilationSettings(),
		sourceFile,
		resolutionHost,
		preferences,
	);

	return moduleSpecifiers[0];
}
