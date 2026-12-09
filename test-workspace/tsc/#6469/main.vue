<script setup lang="ts">
import Comp from './Comp.vue';
import Fallthrough from './Fallthrough.vue';
import Options from './Options.vue';
import Typed from './Typed.vue';

const unrelated = { foo: 1 };
</script>

<template>
	<Comp data-foo-bar />
	<Options data-foo-bar />
	<Typed data-foo-bar />
	<Fallthrough data-foo-bar />
	<Comp tag="span" data-foo-bar />
	<Comp aria-label="x" />
	<Comp v-bind="unrelated" />
	<!-- @vue-expect-error -->
	<Comp :tag="1" />
	<!-- @vue-expect-error -->
	<Comp :tag="1" data-foo-bar />
	<!-- @vue-expect-error -->
	<Fallthrough :tag="1" data-foo-bar />
	<!-- @vue-expect-error -->
	<Comp unknown-prop />
</template>
