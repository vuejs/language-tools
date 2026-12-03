<script setup lang="ts">
import { reactive, ref } from 'vue';
import { Role } from './constants';

const form = reactive({ name: '', ownerId: null as number | null });
const ok = ref(true);
function go(_s: string) {}
</script>

<template>
	<!-- a literal `true` / `false` makes code unreachable for TypeScript wherever it stands, not only as the whole condition -->
	<span v-if="ok" />
	<span v-else-if="false">{{ form.name }}</span>
	<template v-if="false">
		<span v-for="i in 3" :key="i">{{ form.name }}</span>
		<button @click="go(form.name)" />
		<button @click="() => go(form.name)" />
		<input v-model="form.name" />
		<component :is="'div'"><template #default>{{ form.name }}</template></component>
	</template>
	<span v-if="false && ok">{{ form.name }} {{ Role.Admin }}</span>
	<span v-if="false && form.name">{{ form.name }}</span>
	<span v-if="ok && false">{{ form.name }}</span>
	<span v-if="true || ok" />
	<span v-else>{{ form.name }}</span>
	<span>{{ false && form.name }}</span>
	<span>{{ true || form.name }}</span>
	<span>{{ true ? 1 : form.name }}</span>
	<span>{{ false ? Role.Admin : '' }}</span>
	<span :title="false ? form.name : undefined" />
	<span v-show="false && form.name" />
	<span :class="{ a: false && form.name }" />
	<button @click="if (false) go(form.name)" />
	<button @click="false && go(form.name)" />
	<span v-for="i in (false && form.ownerId) || 3" :key="i">{{ form.name }}</span>
</template>
