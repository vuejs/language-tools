<script setup lang="ts">
import { ref } from 'vue';
import { exactType } from '../shared';
import { GenericFunction, Overloaded, Plain, Typed, Weak } from './functional';
import Generic from './Generic.vue';
import { Library } from './library';
import Opted from './Opted.vue';
import Options from './Options.vue';
import Setup from './Setup.vue';

function onClick() {}
const text = ref('');
</script>

<template>
	<!-- attributes and listeners that a component does not declare fall through: accepted by what receives them -->
	<Setup label="a" id="x" class="c" @click="onClick" @pick="v => exactType(v, {} as number)" />
	<Options label="a" id="x" @click="onClick" @pick="v => exactType(v, {} as number)" />
	<Generic :items="[1]" id="x" @click="onClick" @pick="v => exactType(v, {} as number)" />
	<Generic :items="['a']" title="x" v-slot="{ item }">{{ exactType(item, {} as string) }}</Generic>
	<Typed :n="1" id="x" @click="onClick" />
	<Plain :n="1" id="x" @click="onClick" />
	<Weak id="x" @click="onClick" />
	<GenericFunction :value="1" :check="v => exactType(v, {} as number)" id="x" />
	<Library :size="1" id="x" @click="onClick" />
	<Teleport to="body" @event-does-not-exist="onClick" />
	<Overloaded kind="a" a="x" />
	<Overloaded kind="b" :b="1" />

	<!-- what a component declares is still checked, with an undeclared attribute beside it or not -->
	<!-- @vue-expect-error -->
	<Setup :label="1" />
	<!-- @vue-expect-error -->
	<Setup :label="1" id="x" />
	<!-- @vue-expect-error -->
	<Setup id="x" />
	<!-- @vue-expect-error -->
	<Setup label="a" id="x" @pick="(v: string) => v" />
	<!-- @vue-expect-error -->
	<Options :label="1" id="x" />
	<!-- @vue-expect-error -->
	<Generic :items="[1]" id="x" @pick="v => v.toUpperCase()" />
	<!-- @vue-expect-error -->
	<Typed :n="'1'" id="x" />
	<!-- @vue-expect-error -->
	<Plain id="x" />
	<!-- @vue-expect-error -->
	<Weak :a="1" id="x" />
	<!-- @vue-expect-error -->
	<GenericFunction :value="1" :check="v => v.toUpperCase()" id="x" />
	<!-- @vue-expect-error -->
	<Library :size="'1'" id="x" />
	<!-- @vue-expect-error -->
	<Setup label="a" v-model:count="text" />
	<!-- @vue-expect-error -->
	<Overloaded kind="a" :b="1" />

	<!-- what a component does not declare is checked against its root -->
	<Opted label="a" type="button" @click="onClick" />
	<!-- @vue-expect-error `open` is no attribute of the `<button>` it falls through to -->
	<Setup label="a" v-model:open="text" />
	<!-- @vue-expect-error -->
	<Opted label="a" not-an-attribute="x" />
	<!-- @vue-expect-error -->
	<Opted label="a" @not-an-event="onClick" />
</template>
