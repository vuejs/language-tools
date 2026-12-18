<script setup lang="ts">
import basic from './basic.vue';
import other from './other.vue';

defineProps<{ link?: boolean }>();
</script>

<template>
	<basic v-if="link" foo="x" />
	<other v-else foo="x" />
</template>
