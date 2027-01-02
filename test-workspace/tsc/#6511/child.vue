<script setup lang="ts">
import { useSlots } from 'vue';

const slots = useSlots();
const item = { status: 'new' as 'new' | 'done' };
</script>

<template>
	<slot v-if="slots.default" :item />
</template>
