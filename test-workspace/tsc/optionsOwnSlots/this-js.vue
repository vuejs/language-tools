<script>
export default {
	mounted() {
		this.$slots.default?.();
		this.$slots.other?.(1, 2);
	},
};
</script>

<template>
	<slot :item="{ status: /** @type {'new' | 'done'} */ ('new') }" />
</template>
