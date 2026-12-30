<script setup lang="ts">
import { ref, useTemplateRef } from 'vue';
import { exactType } from '../shared';

const { s\u0069ze = 1, ...r\u0065st } = definePr\u006fps<{ size?: number; name: string }>();
const m\u006fdel = defineM\u006fdel({ t\u0079pe: String, requ\u0069red: true });
const co\u006cor = ref('red');
const tint = ref<string>();
const list = ref([1]);
const field = useTemplateR\u0065f('fi\u0065ld');
</script>

<template>
	{{ exactType(color, {} as string) }}
	{{ exactType(co\u006cor, {} as string) }}
	{{ exactType({ co\u006cor }, {} as { color: string }) }}
	{{ exactType(size, {} as number) }}
	{{ exactType(rest.name, {} as string) }}
	{{ exactType(model, {} as string) }}
	<p v-if="t\u0069nt">{{ exactType(tint, {} as string) }}</p>
	<p v-for="t\u0069nt in list">{{ exactType(tint, {} as number) }}</p>
	<input ref="field">
	{{ exactType(field, {} as HTMLInputElement | null) }}
</template>
