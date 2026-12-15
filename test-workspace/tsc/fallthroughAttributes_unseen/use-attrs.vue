<script setup lang="ts">
import { useAttrs } from 'vue';
defineOptions({ inheritAttrs: false });
const attrs = useAttrs();
</script>

<template>
	<div><input v-bind="attrs"></div>
</template>
