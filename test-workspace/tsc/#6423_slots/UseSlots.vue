<script setup vapor lang="ts">
import { useSlots } from 'vue';
const slots = useSlots();
</script>

<template>
	<slot name="title" />
	<component :is="slots.icon" />
</template>
