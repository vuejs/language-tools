<script setup lang="ts">
import basic from './basic.vue';
</script>

<template>
	<basic foo="x" v-bind="$attrs" />
</template>
