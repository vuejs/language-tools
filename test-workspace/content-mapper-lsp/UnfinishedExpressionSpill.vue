<script setup lang="ts">
const foo = { bar: 'x' };
const a = 1, b = 2;
import Child from './UnfinishedExpressionChild.vue';
</script>

<template>
	<a :title="a ? b"></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a @click="a ? b"></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<p>{{ a ? b }}</p>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<Child :opts="foo." />
	<p :title="foo.bar">{{ foo.bar }}</p>
	<Child v-bind="foo." />
	<p :title="foo.bar">{{ foo.bar }}</p>
</template>
