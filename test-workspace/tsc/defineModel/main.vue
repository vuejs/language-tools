<script setup lang="ts">
import { defineComponent, type SlotsType } from 'vue';
import { exactType } from '../shared';
import ScriptSetup from './script-setup.vue';

const ScriptSetupExact = defineComponent({
	// its template renders no slot
	slots: {} as SlotsType<{}>,
	__typeProps: {} as {
		modelValue?: string,
		'c': number,
		'd'?: number,
		'e': string,
		'f'?: string,
		'gG'?: string,
	},
	__typeEmits: {} as {
		'update:modelValue': [modelValue: string | undefined];
		'update:c': [c: number];
		'update:d': [d: number | undefined];
		'update:e': [e: string];
		'update:f': [f: string | undefined];
		'update:gG': [g: string | undefined];
	},
});

// its template has no element: nothing receives the attributes it does not declare
exactType(
	ScriptSetup,
	{} as typeof ScriptSetupExact & { readonly __fallthroughAttributes?: true } & { __VLS_fallthrough: never },
);
</script>

<template>
	<ScriptSetup :c="0" e="" @update:model-value="(x) => exactType(x, {} as string | undefined)"
		@update:c="(x) => exactType(x, {} as number)" @update:d="(x) => exactType(x, {} as number | undefined)"
		@update:e="(x) => exactType(x, {} as string)" @update:f="(x) => exactType(x, {} as string | undefined)"
		@update:g-g="(x) => exactType(x, {} as string | undefined)" />
</template>
