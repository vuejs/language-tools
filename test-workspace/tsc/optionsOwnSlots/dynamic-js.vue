<script>
export default {
	props: { name: { type: String, required: true } },
};
</script>

<template>
	<slot :item="{ status: /** @type {'new' | 'done'} */ ('new') }" />
	<component :is="$slots[name]" />
</template>
