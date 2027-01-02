import { defineFormatTest } from '../utils/format.ts';

// the template gives the lines of the interpolation more indentation, so its text is longer when it is formatted itself
defineFormatTest({
	title: 'interpolation over several lines, in one run',
	languageId: 'vue',
	input: `
<template>
<div>
<p>
{{
foo(
a  ,
b  ,
c  )
}}
</p>
</div>
</template>
	`.trim(),
	output: `
<template>
	<div>
		<p>
			{{
				foo(
					a,
					b,
					c)
			}}
		</p>
	</div>
</template>
	`.trim(),
});
