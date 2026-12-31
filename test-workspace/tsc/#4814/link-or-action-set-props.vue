<!-- @checkRequiredFallthroughAttributes true -->

<script setup lang="ts">
import Action from './action.vue';
import Link from './link.vue';

defineProps<{ link?: boolean }>();
</script>

<template>
	<component :is="link ? Link : Action" :size="link ? 1 : ''" />
</template>
