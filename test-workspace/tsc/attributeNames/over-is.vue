<script setup lang="ts">
import Kebab from './kebab.vue';

defineProps<{ link?: boolean }>();
</script>

<template>
	<component :is="link ? Kebab : 'button'" />
</template>
