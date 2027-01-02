<script>
export default {
	setup(_props, { slots }) {
		slots.default?.();
		return {};
	},
};
</script>

<template>
	<slot :item="{ status: /** @type {'new' | 'done'} */ ('new') }" />
</template>
