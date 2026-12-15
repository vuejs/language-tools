<script setup lang="ts">
import basic from './basic.vue';

defineOptions({ inheritAttrs: false });
defineProps<{ show?: boolean }>();
</script>

<template>
	<div>
		<basic v-if="show" foo="x" v-bind="$attrs" />
	</div>
</template>
