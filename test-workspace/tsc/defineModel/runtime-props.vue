<script setup lang="ts">
import { ref } from 'vue';
import Child from './runtime-props-child.vue';

const foo = ref<string>();
const n = ref(0);
</script>

<template>
	<Child v-model:foo="foo" :a="1" />
	<!-- @vue-expect-error the model of a component with runtime props is typed -->
	<Child v-model:foo="n" />
	<!-- @vue-expect-error -->
	<Child :foo="1" />
</template>
