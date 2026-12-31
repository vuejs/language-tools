<script setup lang="ts">
import Link from './link.vue';

defineProps<{ link?: boolean }>();
</script>

<template>
	<component :is="link ? Link : 'span'" />
</template>
