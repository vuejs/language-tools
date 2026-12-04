import { defineRule } from '@tsslint/config';

// `[]` in a regular expression matches nothing, so the whole expression can never match.
export default defineRule(({ typescript: ts, file, report }) => {
	ts.forEachChild(file, function visit(node) {
		if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) {
			const source = node.getText(file);
			let inClass = false;
			for (let i = 1; i < source.lastIndexOf('/'); i++) {
				const char = source[i];
				if (char === '\\') {
					i++;
				}
				else if (!inClass && char === '[') {
					if (source[i + 1] === ']') {
						report('Empty class.', node.getStart(file), node.getEnd());
						break;
					}
					inClass = true;
				}
				else if (inClass && char === ']') {
					inClass = false;
				}
			}
		}
		ts.forEachChild(node, visit);
	});
});
