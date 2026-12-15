// Preloaded through `NODE_OPTIONS` into the mapper process that tsc starts; takes the expect directives out of every
// transform result and logs them to `VUE_CONTENT_MAPPER_EXPECT_LOG`, with what is needed to place an error under one.
// Without them an error under a directive is reported: at its place in the template, or, when it has none there, at
// its place in the virtual code, which is what TypeScript cannot tell an expect directive apart from.
const fs = require('node:fs');
const path = require('node:path');

const main = process.argv[1] ?? '';
if (path.basename(main) === 'server.js' && path.basename(path.dirname(main)) === 'content-mapper') {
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
			result.diagnosticDirectives.directives = directives.filter(directive => !expects.includes(directive));
		}
		return result;
	};
}
