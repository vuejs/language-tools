<script setup lang="ts">
import { useTemplateRef } from 'vue';
defineOptions({ name: 'Other' });
const props = defineProps<{ depth: number }>();
const self = useTemplateRef('self');
const link = useTemplateRef('link');
defineExpose({ self, link });
</script>

<template>
	<OwnRefExposed v-if="props.depth" ref="self" :depth="props.depth - 1" />
	<!-- @vue-expect-error -->
	<OwnRefExposed v-else-if="props.depth > 1" depth="1" />
	<a v-else ref="link" />
</template>
