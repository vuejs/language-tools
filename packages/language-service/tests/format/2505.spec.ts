import { defineFormatTest } from '../utils/format.ts';

defineFormatTest({
	title: '#' + import.meta.filename.split('.')[0],
	languageId: 'vue',
	input: `
<script setup lang="ts"></script>

<template>
	<!--
		hey
	-->
</template>
	`.trim(),
});
