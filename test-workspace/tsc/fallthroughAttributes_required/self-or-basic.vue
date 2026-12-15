<script setup lang="ts">
import basic from './basic.vue';
import selfOrBasic from './self-or-basic.vue';

defineProps<{ depth?: number }>();
</script>

<template>
	<selfOrBasic v-if="depth" :depth="depth - 1" />
	<basic v-else foo="x" />
</template>
