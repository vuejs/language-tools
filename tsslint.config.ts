import { createIgnorePlugin, defineConfig } from '@tsslint/config';

export default defineConfig([{
	plugins: [
		createIgnorePlugin('tsslint-ignore', true),
	],
	rules: {
		'await-thenable': (await import('./lint/await-thenable-rule.ts')).default,
		'consistent-type-imports': (await import('./lint/consistent-type-imports-rule.ts')).default,
		'curly': (await import('./lint/curly-rule.ts')).default,
		'eqeqeq': (await import('./lint/eqeqeq-rule.ts')).default,
		'for-direction': (await import('./lint/for-direction-rule.ts')).default,
		'no-array-delete': (await import('./lint/no-array-delete-rule.ts')).default,
		'no-async-promise-executor': (await import('./lint/no-async-promise-executor-rule.ts')).default,
		'no-base-to-string': (await import('./lint/no-base-to-string-rule.ts')).default,
		'no-compare-neg-zero': (await import('./lint/no-compare-neg-zero-rule.ts')).default,
		'no-cond-assign': (await import('./lint/no-cond-assign-rule.ts')).default,
		'no-debugger': (await import('./lint/no-debugger-rule.ts')).default,
		'no-dupe-else-if': (await import('./lint/no-dupe-else-if-rule.ts')).default,
		'no-duplicate-case': (await import('./lint/no-duplicate-case-rule.ts')).default,
		'no-duplicate-enum-values': (await import('./lint/no-duplicate-enum-values-rule.ts')).default,
		'no-empty-character-class': (await import('./lint/no-empty-character-class-rule.ts')).default,
		'no-ex-assign': (await import('./lint/no-ex-assign-rule.ts')).default,
		'no-for-in-array': (await import('./lint/no-for-in-array-rule.ts')).default,
		'no-loss-of-precision': (await import('./lint/no-loss-of-precision-rule.ts')).default,
		'no-misused-spread': (await import('./lint/no-misused-spread-rule.ts')).default,
		'no-self-assign': (await import('./lint/no-self-assign-rule.ts')).default,
		'no-unsafe-finally': (await import('./lint/no-unsafe-finally-rule.ts')).default,
		'no-unsafe-unary-minus': (await import('./lint/no-unsafe-unary-minus-rule.ts')).default,
		'no-unused-expressions': (await import('./lint/no-unused-expressions-rule.ts')).default,
		'require-array-sort-compare': (await import('./lint/require-array-sort-compare-rule.ts')).default,
		'require-await': (await import('./lint/require-await-rule.ts')).default,
		'restrict-template-expressions': (await import('./lint/restrict-template-expressions-rule.ts')).default,
		'missing-dependency': (await import('./lint/missing-dependency-rule.ts')).default,
		'type-imports': (await import('./lint/type-imports-rule.ts')).default,
	},
}, {
	include: [
		'packages/language-core/**/*.ts',
		'packages/language-plugin-pug/**/*.ts',
		'packages/tsc/**/*.ts',
	],
	rules: {
		'typescript-services-types': (await import('./lint/typescript-services-types-rule.ts')).default,
	},
}]);
