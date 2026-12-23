<script setup lang="ts">
import { exactType } from '../shared';

declare const name: 'click' | 'input';
declare const enabled: boolean;
declare const item: { save(): void } | undefined;

function handle(event: Event) {
	return event;
}
</script>

<template>
	<button @[name]="handle($event)" />
	<button @[name].once="handle($event); exactType($event, {} as any)" />
	<button @[name]="handle" />
	<button @[name]="event => handle(event)" />
	<button @[name]="enabled && handle" />
	<button @[name]="[handle, handle]" />
	<button v-if="item" @[name]="item.save()" />
	<Transition @[name]="handle($event)" />

	<!-- @vue-expect-error -->
	<button @[name]="handle(1)" />
	<!-- @vue-expect-error -->
	<button @[name]="missing($event)" />
	<!-- @vue-expect-error -->
	<button @[missing]="handle($event)" />
</template>
