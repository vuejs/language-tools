// Preloaded through `NODE_OPTIONS` into the mapper process that tsc starts; takes the expect directives out of every
// transform result and logs them to `VUE_CONTENT_MAPPER_EXPECT_LOG`, with what is needed to place an error under one.
// The other directives are those of the file without its expect directives, so that what the build reports is what the
// user is shown without them: an expect directive also takes in the code that the mapper otherwise ignores.
const fs = require('node:fs');
const path = require('node:path');

const main = process.argv[1] ?? '';
if (['start.js', 'server.js'].includes(path.basename(main)) && path.basename(path.dirname(main)) === 'content-mapper') {
	const { vueContentMapper } = require(path.join(path.dirname(main), 'lib/mapper/vueContentMapper.js'));
	const { DiagnosticDirectivePolicy } = require(path.join(path.dirname(main), 'lib/protocol.js'));
	const transform = vueContentMapper.transform;
	vueContentMapper.transform = function(params) {
		const result = transform.call(this, params);
		const directives = result.diagnosticDirectives?.directives ?? [];
		const expects = directives.filter(directive => directive[4] === DiagnosticDirectivePolicy.Expect);
		if (expects.length) {
			fs.appendFileSync(
				process.env.VUE_CONTENT_MAPPER_EXPECT_LOG,
				JSON.stringify({
					fileName: params.fileName,
					content: params.content,
					text: result.text,
					mappings: result.mappings,
					expects,
				}) + '\n',
			);
			const without = transform.call(this, {
				...params,
				content: params.content.replaceAll('@vue-expect-error', '@vue-expect-xxxxx'),
			});
			if (without.text !== result.text) {
				throw new Error(`The code of ${params.fileName} depends on its expect directives.`);
			}
			result.diagnosticDirectives.directives = without.diagnosticDirectives.directives;
		}
		return result;
	};
}
