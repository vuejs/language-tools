<script lang="ts">
import { defineComponent } from 'vue';
import DropComponent from '@/components/deep/DropComponent.vue';

const components = { DropComponent };

export default defineComponent({
	components,
});
</script>

<template>
	<DropComponent />
</template>
