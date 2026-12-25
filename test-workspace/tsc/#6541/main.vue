<script setup lang="ts">
import NoEvents from './no-events.vue';
import One from './one.vue';
import Two from './two.vue';

const props = defineProps<{ inline: boolean }>();

function handle(count: number) {
	return count;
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
	<!-- @vue-expect-error -->
	<component :is="props.inline ? One : Two" @overflow-change="wrong" />
	<!-- @vue-expect-error -->
	<component :is="props.inline ? One : NoEvents" @overflow-change="wrong" />
	<!-- @vue-expect-error -->
	<component :is="props.inline ? One : Two" @not-there="handle" />
	<!-- @vue-expect-error -->
	<component :is="props.inline ? One : NoEvents" @not-there="handle" />
</template>
