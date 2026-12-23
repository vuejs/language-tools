import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: 'puts no blank where it ends an attribute',
	languageId: 'vue',
	input: `
<template>
	<div v-if=a&&b :[c+d]="e+f" :g=h+i @[j+k].stop='l(m,n)' @o=p(q,r)></div>
	<Comp v-slot:[s+t]="{u}" v-else-if="v&&w" />
</template>
	`.trim(),
	output: `
<template>
	<div v-if=a&&b :[c+d]="e + f" :g=h+i @[j+k].stop='l(m, n)' @o=p(q,r)></div>
	<Comp v-slot:[s+t]="{ u }" v-else-if="v && w" />
</template>
	`.trim(),
});
