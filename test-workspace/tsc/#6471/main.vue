<script setup lang="ts">
import ComputedIs from './ComputedIs.vue';
import InlineIs from './InlineIs.vue';
import NoScriptIs from './NoScriptIs.vue';
import PlainRoot from './PlainRoot.vue';
import Registered from './Registered.vue';
import StaticIs from './StaticIs.vue';

function onClick(event: MouseEvent) {
	return event;
}
</script>

<template>
	<PlainRoot disabled @click="onClick" />
	<InlineIs disabled @click="onClick" />
	<ComputedIs disabled @click="onClick" />
	<InlineIs download target="_blank" />
	<NoScriptIs disabled @click="onClick" />
	<StaticIs disabled @click="onClick" />
	<Registered disabled @click="onClick" />
	<!-- @vue-expect-error -->
	<PlainRoot :href="1" />
	<!-- @vue-expect-error -->
	<InlineIs :href="1" />
	<!-- @vue-expect-error -->
	<InlineIs :disabled="{}" />
	<!-- @vue-expect-error -->
	<InlineIs not-an-attribute />
	<!-- @vue-expect-error -->
	<StaticIs :disabled="{}" />
	<!-- @vue-expect-error -->
	<Registered :href="1" />
</template>
