<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
	name: 'Tree',
	props: { depth: { type: Number, required: true } },
});
</script>

<template>
	<div v-if="depth">
		<!-- by its `name` -->
		<Tree :depth="depth - 1" />
		<!-- @vue-expect-error -->
		<Tree depth="1" />
		<!-- by the name of the file, which Vue resolves as well -->
		<Options :depth="depth - 1" />
		<!-- @vue-expect-error -->
		<Options depth="1" />
	</div>
</template>
