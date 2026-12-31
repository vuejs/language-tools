<script setup lang="ts">
import type Dropped from '../../components/deep/DropComponent.vue';
import type DropComponent from '../../components/deep/DropComponent.vue';

defineProps<{ dropped: typeof Dropped | typeof DropComponent }>();
</script>

<template>
	<div />
</template>
