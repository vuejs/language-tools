<script lang="ts">
export default {
	methods: {
		outer(a: number) {
			return a;
		},
	},
};
</script>

<script setup lang="ts">
function add(a: number) {
	if (a) {
		return a;
	}
}
</script>

<template>
	<div>{{ add(1) }}</div>
</template>
