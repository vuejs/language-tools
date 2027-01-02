<script setup lang="ts">
import GenericSelf from './generic-self.vue';
import GenericSelfName from './generic-self-name.vue';
import MutualA from './mutual-a.vue';
import MutualC from './mutual-c.vue';
import OnlySelf from './only-self.vue';
import RegisteredName from './registered-name.vue';
import SelfAlias from './self-alias.vue';
import SelfPasses from './self-passes.vue';
</script>

<template>
	<!-- a component that imports itself through a path alias ends at its `<button>` -->
	<SelfAlias :depth="1" type="submit" />
	<!-- @vue-expect-error a declared prop is checked whatever the root is -->
	<SelfAlias :depth="'x'" />
	<!-- @vue-expect-error also beside an attribute that goes round -->
	<SelfAlias :depth="'x'" type="submit" />

	<!-- a component that writes an attribute on itself, by the name of its file -->
	<SelfPasses :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<SelfPasses :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<SelfPasses :depth="1" nope="x" />

	<!-- two components that are each other's root end at the `<button>` of one or the `<a>` of the other -->
	<MutualA a="x" type="submit" />
	<MutualA a="x" href="/x" />
	<MutualA a="x" b="y" />
	<!-- @vue-expect-error -->
	<MutualA :a="1" />
	<!-- @vue-expect-error -->
	<MutualA :a="1" type="submit" />
	<!-- @vue-expect-error a name that a level takes before the round closes -->
	<MutualA a="x" :b="1" />

	<MutualC c="x" type="submit" />
	<MutualC c="x" href="/x" />
	<!-- @vue-expect-error -->
	<MutualC :c="1" />

	<!-- a root that only ever is the component itself: nothing receives an attribute -->
	<OnlySelf :depth="1" />
	<!-- @vue-expect-error -->
	<OnlySelf :depth="1" id="x" />

	<!-- the registered component is the root: its prop, and the attributes of its `<a>` -->
	<RegisteredName label="x" href="/x" />
	<RegisteredName label="x" tone="y" />
	<!-- @vue-expect-error -->
	<RegisteredName :label="1" />
	<!-- @vue-expect-error -->
	<RegisteredName label="x" :href="1" />
	<!-- @vue-expect-error -->
	<RegisteredName label="x" :tone="1" />
	<!-- @vue-expect-error -->
	<RegisteredName label="x" nope="x" />

	<!-- a hyphenated name that goes round, and the declared props beside it -->
	<SelfAlias :depth="1" aria-label="x" />
	<!-- @vue-expect-error -->
	<SelfAlias :depth="1" :aria-label="1" />
	<!-- @vue-expect-error -->
	<SelfAlias :depth="'x'" aria-label="x" />
	<MutualA a="x" aria-label="x" />
	<!-- @vue-expect-error -->
	<MutualA :a="1" aria-label="x" />
	<!-- @vue-expect-error -->
	<SelfPasses :depth="1" aria-label="x" nope="x" />
	<!-- @vue-expect-error -->
	<OnlySelf :depth="1" aria-label="x" />

	<!-- generic, itself by a relative import and by the name of its file -->
	<GenericSelf item="a" :depth="1" />
	<GenericSelf item="a" :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<GenericSelf item="a" :depth="'x'" />
	<!-- @vue-expect-error -->
	<GenericSelf item="a" :depth="'x'" type="submit" />
	<!-- @vue-expect-error -->
	<GenericSelf item="a" :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<GenericSelf item="a" :depth="1" nope="x" />

	<GenericSelfName item="a" :depth="1" />
	<GenericSelfName item="a" :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<GenericSelfName item="a" :depth="'x'" />
	<!-- @vue-expect-error -->
	<GenericSelfName item="a" :depth="'x'" type="submit" />
	<!-- @vue-expect-error -->
	<GenericSelfName item="a" :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<GenericSelfName item="a" :depth="1" nope="x" />
</template>
