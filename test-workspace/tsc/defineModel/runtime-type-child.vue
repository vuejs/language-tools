<script setup lang="ts">
import type { PropType } from 'vue';

defineModel('date', { type: Date });
const [time] = defineModel('time', { type: Date, required: true, get: value => String(value) });
const id = defineModel('id', { type: [String, Number] as PropType<string | number>, get: value => `${value}` });
</script>

<template>
	{{ time }} {{ id }}
</template>
