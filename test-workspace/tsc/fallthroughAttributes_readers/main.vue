<script setup lang="ts">
import DeclaresPropsOfOpted from './declares-props-of-opted.vue';
import DeclaresPropsOf from './declares-props-of.vue';
</script>

<template>
	<DeclaresPropsOf label="x" type="submit" />
	<!-- @vue-expect-error the attributes of the root are props of `button.vue`, which this component declares as its own -->
	<DeclaresPropsOf :type="1" />
	<!-- @vue-expect-error -->
	<DeclaresPropsOf :label="1" />
	<DeclaresPropsOf nope="x" />

	<DeclaresPropsOfOpted label="x" type="submit" />
	<!-- @vue-expect-error -->
	<DeclaresPropsOfOpted :type="1" />
	<!-- @vue-expect-error -->
	<DeclaresPropsOfOpted :label="1" />
	<!-- @vue-expect-error -->
	<DeclaresPropsOfOpted nope="x" />
</template>
