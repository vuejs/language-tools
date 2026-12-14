<script setup lang="ts">
import { defineComponent } from 'vue';

const Wrapper = defineComponent({
	props: { modelValue: String, firstName: String },
});
let text = '';
</script>

<template>
	<Wrapper :model-value="text" :first-name="text" />
	<!-- @vue-expect-error -->
	<Wrapper v-model="text" />
	<!-- @vue-expect-error -->
	<Wrapper v-model:first-name="text" />
</template>
