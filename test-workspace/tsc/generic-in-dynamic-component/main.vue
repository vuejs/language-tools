<script setup lang="ts">
import { ref } from 'vue';
import { button, functional, genericFunctional } from './functional';
import Key from './key.vue';
import List from './list.vue';
import NamedKey from './named-key.vue';
import PlainKey from './plain-key.vue';
import Plain from './plain.vue';
import Required from './required.vue';
import Table from './table.vue';

interface User {
	id: number;
	name: string;
}

defineProps<{ compact: boolean; users: User[] }>();

const chosen = ref<User>();

function onUser(user: User) {
	return user.name;
}
function onCount(value: number) {
	return value;
}
function onText(value: string) {
	return value;
}
</script>

<template>
	<!-- the type argument is not inferred from `items` here: an event that not all of them have takes any handler -->
	<component :is="compact ? List : Plain" :items="users" @choose="onUser" />
	<component :is="compact ? Plain : List" :items="users" @choose="user => onUser(user)" />
	<component :is="compact ? List : Plain" :items="users" @choose="chosen = $event" />
	<component :is="compact ? List : Plain" :items="users" @two-words="onUser" />
	<component :is="compact ? List : Plain" :items="users" @count="onCount" />
	<component :is="compact ? Table : Plain" :items="users" @choose="onUser" />
	<component :is="compact ? Table : Plain" :items="users" @count="value => value.toFixed()" />
	<component :is="compact ? List : undefined" :items="users" @choose="onUser" @tap="onUser" />
	<component :is="compact ? List : functional" :items="users" @choose="onUser" />
	<component :is="compact ? genericFunctional : Plain" :items="users" @choose="onUser" />
	<component :is="genericFunctional" :items="users" @pick="onUser" />
	<!-- @vue-expect-error -->
	<component :is="compact ? List : Plain" :items="users" :label="1" />

	<!-- an event that all of them have has its type, also where one is generic -->
	<component :is="compact ? Key : PlainKey" @close="event => event.key.trim()" />
	<component :is="compact ? Key : NamedKey" item="a" @close="event => event.key.trim()" />
	<!-- @vue-expect-error -->
	<component :is="compact ? Key : PlainKey" @close="onText" />
	<!-- @vue-expect-error -->
	<component :is="compact ? Key : NamedKey" item="a" @close="onText" />

	<!-- what depends on no type parameter has its type in a generic function, too -->
	<component :is="button" size="a" @pick="value => value.toFixed()" />
	<component :is="genericFunctional" :items="users" @ready="count => count.toFixed()" />
	<!-- @vue-expect-error -->
	<component :is="button" size="a" @pick="onText" />
	<!-- @vue-expect-error -->
	<component :is="genericFunctional" :items="users" @ready="onText" />

	<!-- alone, the events have the type of the items -->
	<List :items="users" @choose="onUser" />
	<component :is="List" :items="users" @choose="user => user.name.trim()" />
	<!-- @vue-expect-error -->
	<List :items="users" @choose="onText" />
	<!-- @vue-expect-error -->
	<component :is="List" :items="users" @choose="onText" />
	<!-- @vue-expect-error -->
	<Required />
</template>
