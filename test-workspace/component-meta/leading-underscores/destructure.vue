<script setup lang="ts">
const { __typename = 'User', __id = 1, ___triple = 3, _single = true } = defineProps<{
	__typename?: string;
	__id?: number;
	___triple?: number;
	_single?: boolean;
}>();
</script>

<template>
	{{ __typename }} {{ __id }} {{ ___triple }} {{ _single }}
</template>
