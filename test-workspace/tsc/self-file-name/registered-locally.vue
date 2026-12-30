<!-- @strictTemplates true -->
<script lang="ts">
import { defineComponent } from 'vue';

const Other = defineComponent({
	props: { other: { type: String, required: true } },
});

export default defineComponent({
	name: 'Tree',
	components: { RegisteredLocally: Other },
	props: { depth: { type: Number, required: true } },
});
</script>

<template>
	<div v-if="depth">
		<Tree :depth="depth - 1" />
		<RegisteredLocally other="" />
		<!-- @vue-expect-error -->
		<RegisteredLocally :depth="depth - 1" />
	</div>
</template>
