<script setup lang="ts">
import { LibButton } from './library';
defineProps<{ lib?: boolean }>();
</script>

<template>
	<component :is="lib ? LibButton : 'a'" />
</template>
