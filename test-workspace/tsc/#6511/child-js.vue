<script setup>
import { useSlots } from 'vue';

const slots = useSlots();
const item = { status: /** @type {'new' | 'done'} */ ('new') };
</script>

<template>
	<slot v-if="slots.default" :item />
</template>
