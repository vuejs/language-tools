// Appends a `<component>` element that the source does not write, like a plugin that generates
// markup of its own does. The code generation throws for it.
exports.ir = {
	resolveTemplateCompilerOptions(options) {
		const nodeTransforms = [...options.nodeTransforms ?? [], node => {
			// NodeTypes.ROOT
			if (node.type !== 0) {
				return;
			}
			return () => {
				const loc = {
					start: { offset: Number.MAX_VALUE, line: 1, column: 1 },
					end: { offset: Number.MAX_VALUE, line: 1, column: 1 },
					source: '',
				};
				node.children.push({
					// NodeTypes.ELEMENT, ElementTypes.COMPONENT
					type: 1,
					tagType: 1,
					ns: 0,
					tag: 'component',
					props: [],
					children: [],
					isSelfClosing: true,
					loc,
				});
			};
		}];
		return { ...options, nodeTransforms };
	},
};
