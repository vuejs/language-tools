<script lang="ts">
export default {
	props: { msg: { type: String, required: true } },
	data: () => ({ count: 0 }),
};
</script>

<template>
	<p>{{ msg }} {{ count }}</p>
</template>
