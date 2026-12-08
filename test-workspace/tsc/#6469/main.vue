<script setup lang="ts">
import Comp from './Comp.vue';
import Options from './Options.vue';
import Typed from './Typed.vue';
</script>

<template>
	<Comp data-foo-bar />
	<Options data-foo-bar />
	<Typed data-foo-bar />
	<Comp tag="span" data-foo-bar />
	<Comp aria-label="x" />
	<!-- @vue-expect-error -->
	<Comp :tag="1" />
	<!-- @vue-expect-error -->
	<Comp unknown-prop />
</template>
