<script lang="ts">
import { defineComponent } from 'vue';
import { options } from './options';
export default defineComponent(options);
</script>

<script setup lang="ts">
import { exactType } from '../../shared';
const setup = 1;
</script>

<template>
	<div>
		<Self v-if="setup" :required="required" @event="id => exactType(id, {} as number)" />
		<!-- @vue-expect-error a required prop is missing -->
		<Self v-else />
	</div>
</template>
