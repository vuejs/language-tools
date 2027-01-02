<script setup lang="ts">
const pages = ['a', 'ellipsis'] as ('a' | 'ellipsis')[];
const obj = { n: 1 as number | undefined };
function use(n: number) {
	return n;
}
</script>

<template>
	<template v-for="page in pages">
		<span v-if="page === 'ellipsis' || !obj.n" />
		<!-- should report TS2578: the directive is unused -->
		<!-- @vue-expect-error -->
		<button v-else @click="use(obj.n)" />
	</template>
</template>
