<script setup lang="ts">
import basic from './basic.vue';
import elementRoot from './element-root.vue';

defineProps<{ plain?: boolean }>();
</script>

<template>
	<component :is="plain ? elementRoot : basic" foo="x" />
</template>
