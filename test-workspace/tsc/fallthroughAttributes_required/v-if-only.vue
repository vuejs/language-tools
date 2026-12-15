<script setup lang="ts">
import basic from './basic.vue';

defineProps<{ show?: boolean }>();
</script>

<template>
	<basic v-if="show" foo="x" />
</template>
