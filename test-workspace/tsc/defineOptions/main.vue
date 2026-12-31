<!-- @strictTemplates true -->

<script lang="ts">
import { defineOptions } from 'vue';

const sharedOptions = { name: 'Parent' };
</script>

<script setup lang="ts">
import Empty from './empty.vue';
import Script from './script.vue';
import Spread from './spread.vue';
import Wrapped from './wrapped.vue';

defineOptions(sharedOptions);
</script>

<template>
	<Empty disabled />
	<!-- @vue-expect-error inheritAttrs: false -->
	<Script disabled />
	<!-- @vue-expect-error inheritAttrs: false -->
	<Spread disabled />
	<!-- @vue-expect-error inheritAttrs: false -->
	<Wrapped disabled />
</template>
