<script setup lang="ts" generic="T">
import { useGenericStore } from './useGenericStore';
defineProps<{ item: T }>();
const store = useGenericStore();
defineExpose({ store });
</script>
<template>
	<div>{{ store.items }}</div>
</template>
