<template>
	<Kebab @foo-bar="onFoo" />
	<Kebab @update:foo-bar="onFoo" />
	<Names @foo-bar="onFoo" />
	<OtherNames @foo-bar="onFoo" />
</template>

<script setup lang="ts">
import { defineComponent } from 'vue';

const Kebab = defineComponent({
	emits: {
		'foo-bar': () => true,
		'update:fooBar': () => true,
	},
});
const Names = defineComponent({ emits: ['fooBar'] });
const OtherNames = defineComponent({ emits: ['fooBar', 'other'], name: 'foo-bar' });
function onFoo() {}
</script>
