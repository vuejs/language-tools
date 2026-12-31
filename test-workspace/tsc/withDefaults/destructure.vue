<script setup lang="ts">
import { exactType } from '../shared';

const { a, b = 1 } = withDefaults(defineProps<{ a?: string; b?: number }>(), { a: 'hi' });
defineModel<string>({ default: props => props.a });
</script>

<template>
	{{ exactType(a, {} as string) }}
	{{ exactType(b, {} as number) }}
	{{ exactType($props.a, {} as string) }}
	{{ exactType($props.b, {} as number | undefined) }}
</template>
