<script setup lang="ts">
import { exactType } from '../shared';

defineProps<{ "a'b"?: number; 'c\\d'?: number }>();
defineEmits<{ "x'y": [value: number] }>();
defineSlots<{ "s't"(props: { value: number }): any }>();
defineModel<string, 'foo'>('m\\n');
defineModel<string>("it's");
const quoted = defineModel('q\'d', { type: Number, default: 1 });
defineModel(`t's`, { type: Number, required: true });

exactType(quoted.value, {} as number);
</script>

<template>
	<slot name="s't" :value="1" />
	<!-- @vue-expect-error -->
	<slot name="s't" value="1" />
</template>
