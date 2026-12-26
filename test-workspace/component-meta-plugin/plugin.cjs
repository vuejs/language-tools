// A codegen plugin that gives every component a prop with a default.
exports.codegen = file => {
	const defaults = file.name('contributedDefaults');
	return {
		setupBody: () => [`const ${defaults} = { contributed: 1 };\n`],
		props: () => [{ type: '{ contributed?: number }', defaults: `typeof ${defaults}` }],
	};
};
