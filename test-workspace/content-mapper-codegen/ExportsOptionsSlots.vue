<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
	props: { msg: { type: String, required: true } },
	setup(props, ctx) {
		return { hasDefault: !!ctx.slots.default, shown: props.msg };
	},
});
</script>

<template>
	<p>{{ shown }}<slot :n="1" /></p>
</template>
