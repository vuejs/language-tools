<script setup lang="ts">
import basic from './basic.vue';

defineOptions({ inheritAttrs: false });
</script>

<template>
	<!-- @vue-expect-error nothing receives the attributes of the component: `bar` is its own to pass -->
	<basic foo="x" />
</template>
