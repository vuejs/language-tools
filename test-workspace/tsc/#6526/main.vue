<script setup lang="ts">
import { ref } from 'vue';
import Callback from './callback.vue';
import Optional from './optional.vue';
import Picker from './picker.vue';
import Transformed from './transformed.vue';

const picked = ref<'a' | 'b'>('a');
const id = ref('1');
const callback = ref<() => string>();
</script>

<template>
	<Picker v-model="picked" :options="['a', 'b']" />
	<!-- @vue-expect-error without `required` or a default, Vue lets the component write `undefined` -->
	<Optional v-model="picked" />
	<!-- the parent gets what the `set` option returns -->
	<Transformed v-model:id="id" />
	<Callback v-model="callback" />
</template>
