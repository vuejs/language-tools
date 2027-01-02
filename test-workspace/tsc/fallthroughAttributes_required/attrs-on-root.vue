<script setup lang="ts">
import basic from './basic.vue';
</script>

<template>
	<!-- @vue-expect-error `bar` is required, and the tag does not set it -->
	<basic foo="x" v-bind="$attrs" />
</template>
