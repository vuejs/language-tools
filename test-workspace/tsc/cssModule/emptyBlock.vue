<template>
	<!-- @vue-expect-error: Vue drops an empty block, and the component has no `$style` -->
	<p :class="$style.foo"></p>
	<p :class="named.foo"></p>
</template>

<style module>

</style>

<style module="named">
.foo {}
</style>
