<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
	props: { label: { type: String, required: true } },
	emits: { pick: (value: number) => value > 0 },
});
</script>

<template>
	<button>{{ label }}</button>
</template>
