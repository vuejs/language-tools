<script setup lang="ts">
import DeclaresPropsOfOpted from './declares-props-of-opted.vue';
import DeclaresPropsOf from './declares-props-of.vue';
import DeclaresPropsWithFallthrough from './declares-props-with-fallthrough.vue';
</script>

<template>
	<DeclaresPropsOf label="x" type="submit" />
	<!-- @vue-expect-error `ComponentProps` of `button.vue` is what it declares: `type` is looked up through the root -->
	<DeclaresPropsOf :type="1" />
	<!-- @vue-expect-error -->
	<DeclaresPropsOf :label="1" />
	<!-- @vue-expect-error -->
	<DeclaresPropsOf nope="x" />

	<DeclaresPropsOfOpted label="x" type="submit" />
	<!-- @vue-expect-error -->
	<DeclaresPropsOfOpted :type="1" />
	<!-- @vue-expect-error -->
	<DeclaresPropsOfOpted :label="1" />
	<!-- @vue-expect-error -->
	<DeclaresPropsOfOpted nope="x" />

	<DeclaresPropsWithFallthrough label="x" type="submit" />
	<!-- @vue-expect-error the attributes of the root are declared as props through `ComponentPropsWithFallthrough` -->
	<DeclaresPropsWithFallthrough :type="1" />
	<!-- @vue-expect-error -->
	<DeclaresPropsWithFallthrough :label="1" />
	<!-- @vue-expect-error -->
	<DeclaresPropsWithFallthrough nope="x" />
</template>
