<script>
import { h } from 'vue';

export default {
	render() {
		return h('div', this.$slots.default?.());
	},
};
</script>

<template>
	<slot :item="{ status: /** @type {'new' | 'done'} */ ('new') }" />
</template>
