<!-- @strictTemplates true -->
<script setup lang="ts">
defineOptions({ name: 'Library' });
defineProps<{ depth: number }>();
</script>

<template>
	<div v-if="depth">
		<!-- the component that is registered globally by the name of this file, and not this one -->
		<Registered other="" />
		<!-- @vue-expect-error -->
		<Registered :depth="depth - 1" />
		<!-- this one, whatever is registered by its `name` -->
		<Library :depth="depth - 1" />
		<!-- @vue-expect-error -->
		<Library other="" />
	</div>
</template>
