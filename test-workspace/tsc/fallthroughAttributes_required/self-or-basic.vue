<script setup lang="ts">
import basic from './basic.vue';
import selfOrBasic from './self-or-basic.vue';

defineProps<{ depth?: number }>();
</script>

<template>
	<selfOrBasic v-if="depth" :depth="depth - 1" />
	<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
	<basic v-else foo="x" />
</template>
