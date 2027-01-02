<script lang="ts">
import { wrap } from './wrap';

export default wrap({
	setup(_props: {}, ctx: { slots: Record<string, unknown> }) {
		return { hasFoot: !!ctx.slots.foot };
	},
});
</script>

<template>
	<div><slot name="foot" :n="1" /></div>
</template>
