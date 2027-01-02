<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
	props: { name: { type: String, required: true } },
});
</script>

<template>
	<slot :item="{ status: 'new' as 'new' | 'done' }" />
	<component :is="$slots[name]" />
</template>
