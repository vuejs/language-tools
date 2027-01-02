<script setup lang="ts">
import { Button } from './library';

defineProps<{ variant?: 'primary' | 'ghost' }>();
</script>

<template>
	<Button label="x" />
</template>
