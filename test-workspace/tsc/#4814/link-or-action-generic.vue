<script setup lang="ts" generic="T">
import Action from './action.vue';
import Link from './link.vue';

defineProps<{ link?: T }>();
</script>

<template>
	<component :is="link ? Link : Action" />
</template>
