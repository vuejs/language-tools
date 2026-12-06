// A codegen plugin that fails for one file after writing part of its output (#6456): left in
// place, that part would hide the file's errors.
exports.codegen = file => ({
	rewrite({ scriptSetup }) {
		if (file.fileName.endsWith('/failing.vue')) {
			scriptSetup.insertBefore(0, '// @ts-nocheck\n');
			throw new Error('plugin failed for this file');
		}
	},
});
