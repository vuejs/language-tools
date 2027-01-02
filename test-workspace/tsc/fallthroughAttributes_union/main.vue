<script setup lang="ts">
import GenericMembers from './generic-members.vue';
import GenericWrapper from './generic-wrapper.vue';
import Generic from './generic.vue';
import Union from './union.vue';
import Wrapper from './wrapper.vue';

// Vue passes a prop that a component declares on to nothing, also one that only some members of its union have: the
// prop of the same name of `text.vue`, another type, is out of reach
declare const props: { kind: 1; open: boolean };
const onNumber = (_value: number) => {};
const onText = (_value: string) => {};
</script>

<template>
	<Union :kind="1" :open="true" :aria-tone="true" hint="hint" @close="onNumber" />
	<Union v-bind="props" hint="hint" />
	<Union :kind="2" hint="hint" />
	<!-- @vue-expect-error -->
	<Union :kind="1" hint="hint" />
	<!-- @vue-expect-error -->
	<Union :kind="2" :open="true" />
	<!-- @vue-expect-error -->
	<Union :kind="2" open="open" />
	<!-- @vue-expect-error -->
	<Union :kind="1" :open="true" aria-tone="tone" />
	<!-- @vue-expect-error -->
	<Union :kind="1" :open="true" @close="onText" />

	<Generic :items="[1]" :kind="1" :open="true" hint="hint" @close="onNumber" />
	<!-- @vue-expect-error -->
	<Generic :items="[1]" :kind="2" :open="true" />
	<!-- @vue-expect-error -->
	<Generic :items="[1]" :kind="1" :open="true" @close="onText" />

	<Wrapper :kind="1" :open="true" hint="hint" />
	<!-- @vue-expect-error -->
	<Wrapper :kind="2" open="open" />

	<GenericWrapper :items="[1]" :kind="1" :open="true" hint="hint" />
	<!-- @vue-expect-error -->
	<GenericWrapper :items="[1]" :kind="1" open="open" />

	<!-- of two generic components: what `pick` gives is the type argument of each, and `count` gives a number -->
	<GenericMembers named @pick="onText" @count="onNumber" />
	<!-- @vue-expect-error -->
	<GenericMembers named @count="onText" />
</template>
