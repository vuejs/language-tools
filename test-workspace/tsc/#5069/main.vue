<template>
	<p>{{ msg }}</p>
	<input v-model="msg">
	<p>{{ msg2 }}</p>
	<input v-model="msg2">
</template>

<script lang="ts">
import { defineComponent, ref } from 'vue';

export default defineComponent({
	expose: ['msg'],
	setup() {
		const msg = ref('hello');
		const msg2 = ref('world');
		return { msg, msg2 };
	},
});
</script>
