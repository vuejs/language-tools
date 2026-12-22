<script setup lang="ts">
import X from '@/root-and-binding.vue';
import Needs from './needs.vue';

defineProps<{ depth: number }>();
</script>

<template>
	<!-- the root, which is the component itself, and an element in it that binds the attributes -->
	<X v-if="depth" :depth="depth - 1">
		<!-- @vue-expect-error `label` is required, and the tag does not set it -->
		<Needs v-bind="$attrs" />
	</X>
</template>
