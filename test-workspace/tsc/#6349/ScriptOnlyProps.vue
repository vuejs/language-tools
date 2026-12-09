<script lang="ts">
import { defineComponent } from 'vue';
export default defineComponent({
	data: () => ({ count: 1 }),
});
</script>

<template>
	<slot name="title" :n="count" />
</template>
