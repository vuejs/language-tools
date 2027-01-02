<script lang="ts">
export default { props: { foo: { type: String, required: true } } } as any;
</script>

<template>
	<div><Asserted foo="a" /></div>
</template>
