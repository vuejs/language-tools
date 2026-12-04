import { defineRule } from '@tsslint/config';

export default defineRule(({ typescript: ts, file, report }) => {
	ts.forEachChild(file, function visit(node) {
		if (node.kind === ts.SyntaxKind.DebuggerStatement) {
			report('Unexpected `debugger` statement.', node.getStart(file), node.getEnd());
		}
		ts.forEachChild(node, visit);
	});
});
