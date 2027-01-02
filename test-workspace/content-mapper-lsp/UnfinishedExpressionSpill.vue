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
	<a :title="a)"></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a :title="a b"></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a :title="a}"></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a v-if="["></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<p>{{ { }}</p>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a :title="foo("></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<Child :opts="(a" />
	<p :title="foo.bar">{{ foo.bar }}</p>
	<Child :opts="{" />
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a @click="a ? "></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a :title="`abc"></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a @click="{ "></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<Child :opts="/ab" />
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a :title="'abc"></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<a :title="/ab"></a>
	<p :title="foo.bar">{{ foo.bar }}</p>
	<Child :opts="// c" />
	<p :title="foo.bar">{{ foo.bar }}</p>
	<Child :opts="/* c" />
	<p :title="foo.bar">{{ foo.bar }}</p>
	<Child :opts="a // c" />
	<p :title="foo.bar">{{ foo.bar }}</p>
</template>
