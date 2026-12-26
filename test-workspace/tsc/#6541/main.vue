<script setup lang="ts">
import Generic from './generic.vue';
import Names from './names.vue';
import NoEvents from './no-events.vue';
import One from './one.vue';
import Text from './text.vue';
import Two from './two.vue';

const props = defineProps<{ inline: boolean; kind: 'one' | 'two' | 'none' }>();

function handle(count: number) {
	return count;
}
function either(value: number | string) {
	return value;
}
function wrong(count: string) {
	return count;
}
</script>

<template>
	<component :is="props.inline ? One : Two" @overflow-change="handle" />
	<component :is="props.inline ? Two : One" @overflowChange="handle" />
	<component :is="props.inline ? One : Two" @overflow-change="count => count.toFixed()" />
	<component :is="props.inline ? One : Two" @item-select="name => name.trim()" />
	<component :is="props.inline ? One : NoEvents" @overflow-change="handle" />
	<component :is="props.inline ? NoEvents : Two" @overflow-change="count => count.toFixed()" />
	<component :is="props.inline ? One : Generic" @overflow-change="handle" />
	<component :is="props.inline ? Names : Two" @overflow-change="handle" />
	<component :is="props.inline ? One : 'div'" @overflow-change="handle" />
	<component :is="{ one: One, two: Two, none: NoEvents }[props.kind]" @overflow-change="handle" />
	<component v-for="(part, index) in [One, Two]" :is="part" :key="index" @overflow-change="handle($event)" />
	<component :is="props.inline ? One : Text" @overflow-change="either" />
	<!-- @vue-expect-error -->
	<component :is="props.inline ? One : Two" @overflow-change="wrong" />
	<!-- @vue-expect-error -->
	<component :is="props.inline ? One : NoEvents" @overflow-change="wrong" />
	<!-- @vue-expect-error -->
	<component :is="props.inline ? One : Two" @not-there="handle" />
	<!-- @vue-expect-error -->
	<component :is="props.inline ? One : NoEvents" @not-there="handle" />
	<!-- @vue-expect-error -->
	<component :is="props.inline ? One : Text" @overflow-change="handle" />
</template>
