<script>
import { wrap } from './wrap';

export default wrap({
	/**
	 * @param {{}} _props
	 * @param {{ slots: Record<string, unknown> }} ctx
	 */
	setup(_props, ctx) {
		return { hasFoot: !!ctx.slots.foot };
	},
});
</script>

<template>
	<div><slot name="foot" :n="1" /></div>
</template>
