<script setup lang="ts">
import { exactType } from '../shared';
import { Button, Icon, LibButton } from './library';
import Wrapper from './wrapper.vue';
</script>

<template>
	<!-- the type does not say what the attributes fall through to: any name is accepted -->
	<LibButton labell="x" @presss="() => {}" />

	<Button label="x" type="submit" title="x" class="x" data-x="1" @press="exactType($event, {} as number)" @focus="() => {}" />
	<!-- @vue-expect-error -->
	<Button labell="x" />
	<!-- @vue-expect-error -->
	<Button @presss="() => {}" />
	<!-- @vue-expect-error -->
	<Button :label="1" />
	<!-- @vue-expect-error -->
	<Button :type="1" />

	<!-- nothing receives the attributes -->
	<Icon icon="x" />
	<!-- @vue-expect-error -->
	<Icon title="x" />

	<!-- through a component that has it as its root -->
	<Wrapper variant="ghost" type="submit" @press="exactType($event, {} as number)" />
	<!-- @vue-expect-error -->
	<Wrapper varaint="ghost" />
	<!-- @vue-expect-error -->
	<Wrapper @presss="() => {}" />
</template>
