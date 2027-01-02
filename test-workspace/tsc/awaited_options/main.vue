<script lang="ts">
import { defineComponent } from 'vue';

// The generated code copies both options. Where `await` is not allowed, TypeScript reads `await (…)` as the call of a
// function of that name, which has no type, and the tags are not checked.
export default defineComponent({
	components: { Child: (await (import('./Child.vue'))).default },
	directives: { size: (await (import('./directives'))).size },
});
</script>

<template>
	<Child v-size="1" :count="1" />
	<!-- @vue-expect-error -->
	<Child count="1" />
	<!-- @vue-expect-error -->
	<i v-size="'1'" />
</template>
