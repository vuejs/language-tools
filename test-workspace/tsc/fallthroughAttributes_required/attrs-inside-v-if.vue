<script setup lang="ts">
import basic from './basic.vue';

defineOptions({ inheritAttrs: false });
defineProps<{ show?: boolean }>();
</script>

<template>
	<div>
		<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
		<basic v-if="show" foo="x" v-bind="$attrs" />
	</div>
</template>
