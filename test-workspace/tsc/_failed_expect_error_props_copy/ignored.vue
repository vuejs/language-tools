<script setup lang="ts">
import Generic from './generic.vue';
import SpanRoot from './span-root.vue';
import Tagged from './tagged.vue';

const obj = { cb: (n: number) => n, req: 1 };
const ok = Math.random() > 0.5;
</script>

<template>
	<!-- each directive has a real error under it -->
	<div>
		<!-- @vue-ignore -->
		<Tagged :cb="n => n.toFixed()" :req="1" />
		<!-- @vue-ignore -->
		<SpanRoot req="a" :unknownProp="1" />
		<!-- @vue-ignore -->
		<Tagged :cb="n => n.toFixed()" />
		<!-- @vue-ignore -->
		<UnknownComponent :cb="n => n.toFixed()" />
		<!-- @vue-ignore -->
		<Tagged :cb="n => n.toFixed()" req="a" @done="(s: string) => s" />
		<!-- @vue-ignore -->
		<Tagged v-if="ok" :cb="(n: string) => n" req="a" />
		<!-- @vue-ignore -->
		<Tagged v-for="i in 3" :key="i" :cb="n => n.toFixed()" :req="i" />
		<Tagged :cb="n => n.toFixed()" req="a">
			<!-- @vue-ignore -->
			<Tagged :cb="n => n.toFixed()" :req="2" />
		</Tagged>
		<!-- @vue-ignore -->
		<Tagged :cb="n => n.toFixed()" req="a" v-slot="{ nope }">{{ nope }}</Tagged>
		<!-- @vue-ignore -->
		<Generic :items="[1]" :cb="x => x.big()" />
		<!-- @vue-ignore -->
		<Tagged v-bind="obj" />
	</div>
</template>
