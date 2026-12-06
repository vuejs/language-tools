// A plugin whose code generation fails for one file after writing part of its output (#6456):
// left in place, that part would hide the file's errors.
module.exports = () => ({
	version: 2.2,
	resolveEmbeddedCode(fileName, _ir, code) {
		if (fileName.endsWith('/failing.vue') && code.id.startsWith('script_')) {
			code.content.unshift('// @ts-nocheck\n');
			throw new Error('plugin failed for this file');
		}
	},
});
