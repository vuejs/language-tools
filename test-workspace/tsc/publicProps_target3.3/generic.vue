<script setup lang="ts" generic="T">
defineProps<{ item: T }>();
defineModel<T>({ required: true });
</script>

<template>
	<slot :item="item" />
</template>
