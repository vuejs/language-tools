export * from './lib/codegen/codeFeatures';
export * from './lib/codegen/template';
export * from './lib/compilerOptions';
export * from './lib/languagePlugin';
export * from './lib/parsers/scriptRanges';
export * from './lib/parsers/scriptSetupRanges';
export * from './lib/plugins';
export * from './lib/template/compile';
export * from './lib/types';
export * from './lib/utils/collectBindings';
export * from './lib/utils/forEachTemplateNode';
export * from './lib/utils/parseSfc';
export * from './lib/utils/shared';
export * from './lib/virtualCode';

export { names } from './lib/codegen/names';
export { camelizeCode } from './lib/codegen/utils/camelized';
export { tsCodegen } from './lib/plugins/vue-tsx';

// what this package has given since 3.0; the packages here take Volar.js 2.5 from `@volar/language-core`
export * from '@volar/language-core-2.4';
