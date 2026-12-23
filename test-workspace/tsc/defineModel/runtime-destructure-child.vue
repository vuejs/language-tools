<script setup lang="ts">
import type { PropType } from 'vue';
import { exactType } from '../shared';

const [model, modifiers] = defineModel({ type: Object as PropType<{ id: number }>, default: () => ({ id: 1 }) });
const [title] = defineModel('title', { type: String, required: true });
// the prop is a string, the ref a number
const [size] = defineModel('size', { type: String, get: value => value?.length ?? 0 });

exactType(model.value, {} as { id: number });
exactType(title.value, {} as string);
exactType(size.value, {} as number | undefined);
</script>

<template>
	{{ modifiers }}
</template>
