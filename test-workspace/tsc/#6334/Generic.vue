<script setup lang="ts" generic="T">
defineProps<{ items: T[] }>();
defineEmits<{ pick: [item: T] }>();
defineSlots<{ default(props: { item: T }): any }>();
</script>

<template>
	<ul><slot :item="items[0]!" /></ul>
</template>
