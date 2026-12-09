import { type CompilerOptions, getBaseTransformPreset, parse, transform } from '@vue/compiler-dom';
import { transformElement } from './transforms/transformElement';
import { transformText } from './transforms/transformText';
import { transformFor } from './transforms/vFor';
import { transformIf } from './transforms/vIf';
import { setInnerLocs } from './utils';

export function compileTemplate(source: string, options: CompilerOptions) {
	const [nodeTransforms, directiveTransforms] = getBaseTransformPreset();
	const resolvedOptions: CompilerOptions = {
		...options,
		comments: true,
		nodeTransforms: [
			nodeTransforms[0]!, // transformVBindShorthand
			transformIf,
			transformFor,
			transformElement,
			transformText,
			...options.nodeTransforms || [],
		],
		directiveTransforms: {
			...directiveTransforms,
			...options.directiveTransforms,
		},
	};

	const ast = parse(source, resolvedOptions);
	setInnerLocs(ast, source);
	transform(ast, resolvedOptions);
	return ast;
}
