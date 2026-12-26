<script setup lang="ts">
import Child from './child.vue';
import { Functional } from './functional';
import Generic from './generic.vue';
import Tagged from './tagged.vue';

const obj = { cb: (n: number) => n };
const ok = Math.random() > 0.5;
const key = 'cb';
</script>

<template>
	<!-- each should report TS2578: nothing is wrong under the directive -->
	<div>
		<!-- @vue-expect-error -->
		<Functional :cb="n => n.toFixed()" />
		<!-- @vue-expect-error -->
		<Generic :items="[1]" :cb="x => x.toFixed()" />
		<!-- @vue-expect-error -->
		<Child v-bind="obj" :cb="n => n.toFixed()" />
		<!-- @vue-expect-error -->
		<Child :[key]="n => n.toFixed()" />
		<!-- @vue-expect-error -->
		<Child v-for="i in 3" :key="i" :cb="n => n.toFixed()" />
		<!-- @vue-expect-error -->
		<Child v-if="ok" :cb="n => n.toFixed()" />
		<Tagged :cb="n => n.toFixed()" req="a">
			<!-- @vue-expect-error -->
			<Child :cb="n => n.toFixed()" />
		</Tagged>
	</div>
</template>
