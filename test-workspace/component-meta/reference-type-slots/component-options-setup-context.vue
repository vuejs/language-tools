<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
	name: 'SetupContext',
	props: { foo: { type: String, default: 'bar' } },
	setup(props, ctx) {
		return { hasDefault: !!ctx.slots.default, shown: props.foo };
	},
});
</script>

<template>
	<slot name="no-bind"></slot>
	<slot :num="123"></slot>
	<slot name="named-slot" str="str"></slot>
	<slot name="vbind" v-bind="{ num: 123, str: 'str' }"></slot>
</template>
