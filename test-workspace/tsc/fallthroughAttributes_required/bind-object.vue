<script setup lang="ts">
import basic from './basic.vue';

const rest = { bar: 'x' };
</script>

<template>
	<basic foo="x" v-bind="rest" />
</template>
