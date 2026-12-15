<script setup lang="ts">
import { Functional } from './roots';
defineProps<{ fn?: boolean }>();
</script>

<template>
	<component :is="fn ? Functional : 'a'" />
</template>
