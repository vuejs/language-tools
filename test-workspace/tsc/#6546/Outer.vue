<script setup lang="ts" generic="T">
import Field from './Field.vue';

defineProps<{ value: T }>();
</script>

<template>
	<!-- @vue-generic {T} -->
	<Field :value="value" />
</template>
