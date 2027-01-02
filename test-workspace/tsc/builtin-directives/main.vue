<script setup lang="ts">
const msg = 'hello';
const deps = [1, 2];
declare const maybeMsg: string | null | undefined;
declare const flag: boolean;
declare const count: number;
</script>

<template>
	<div v-html="msg" />
	<div v-text="msg" />
	<div v-cloak />
	<div v-memo="deps" />

	<!-- `innerHTML` is not set for `null` and `undefined` -->
	<div v-html="maybeMsg" />
	<!-- @vue-expect-error -->
	<div v-html="count" />

	<!-- `v-text` displays any value as an interpolation does -->
	<div v-text="maybeMsg" />
	<div v-text="flag" />
	<div v-text="count" />
	<div v-text="{ msg }" />
</template>
