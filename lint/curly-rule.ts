import { defineRule } from '@tsslint/config';
import type * as ts from 'typescript';

export default defineRule(({ typescript: ts, file, report }) => {
	const check = (body: ts.Statement, keyword: string) => {
		if (ts.isBlock(body)) {
			return;
		}
		report(`Expected { after '${keyword}'.`, body.getStart(file), body.getEnd()).withFix(
			'Wrap the statement in braces.',
			() => [{
				fileName: file.fileName,
				textChanges: [
					{ newText: '{', span: { start: body.getStart(file), length: 0 } },
					{ newText: '}', span: { start: body.getEnd(), length: 0 } },
				],
			}],
		);
	};
	ts.forEachChild(file, function visit(node) {
		if (ts.isIfStatement(node)) {
			check(node.thenStatement, 'if');
			if (node.elseStatement && !ts.isIfStatement(node.elseStatement)) {
				check(node.elseStatement, 'else');
			}
		}
		else if (ts.isWhileStatement(node)) {
			check(node.statement, 'while');
		}
		else if (ts.isDoStatement(node)) {
			check(node.statement, 'do');
		}
		else if (ts.isForStatement(node)) {
			check(node.statement, 'for');
		}
		else if (ts.isForInStatement(node)) {
			check(node.statement, 'for-in');
		}
		else if (ts.isForOfStatement(node)) {
			check(node.statement, 'for-of');
		}
		ts.forEachChild(node, visit);
	});
});
