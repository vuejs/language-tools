<script setup lang="ts">
import One from './One.vue';
import Two from './Two.vue';

const { inline } = defineProps<{ inline: boolean }>();
const handle = (count: number) => count;
const wrong = (count: string) => count;
const either = (value: string | number) => value;
</script>

<template>
	<component :is="inline ? One : Two" @overflow-change="handle" />
	<component :is="inline ? One : Two" @overflowChange="handle" />
	<component :is="inline ? One : Two" @overflow-change="count => handle(count)" />
	<component :is="inline ? One : Two" @change="either" />
	<!-- @vue-expect-error [the event has a number] -->
	<component :is="inline ? One : Two" @overflow-change="wrong" />
	<!-- @vue-expect-error [neither has the event] -->
	<component :is="inline ? One : Two" @not-there="handle" />
</template>
