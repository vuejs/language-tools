<template>
	<p>{{ msg }} {{ msg2 }} {{ count }} {{ double }}</p>
</template>

<script lang="ts">
export default {
	expose: ['msg'],
	data: () => ({ count: 1 }),
	computed: {
		double(): number {
			return this.count * 2;
		},
	},
	setup() {
		return { msg: 'hello', msg2: 'world' };
	},
};
</script>
