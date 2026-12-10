<script lang="ts">
/**
 * My awesome component description
 *
 * @since 1.2.0
 * @example <MyComponent title="Hello" />
 */
export default {
	name: 'MyComponent',
	props: {
		/**
		 * The title prop
		 */
		title: {
			type: String,
			required: true,
		},
	},
};
</script>

<template>
	<div>{{ title }}</div>
</template>
