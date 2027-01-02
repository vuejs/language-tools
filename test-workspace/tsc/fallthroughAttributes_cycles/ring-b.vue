<script setup lang="ts" generic="T extends string">
import RingC from './ring-c.vue';

defineProps<{ b: T }>();
</script>

<template>
	<RingC :c="b" />
</template>
