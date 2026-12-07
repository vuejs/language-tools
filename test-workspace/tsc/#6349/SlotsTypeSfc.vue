<script lang="ts">
import { defineComponent, type SlotsType } from 'vue';
export default defineComponent({
	slots: Object as SlotsType<{ title?: () => unknown }>,
});
</script>

<template>
	<slot name="title" />
</template>
