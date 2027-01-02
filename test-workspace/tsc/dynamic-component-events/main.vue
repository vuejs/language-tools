<script setup lang="ts">
import { ref } from 'vue';
import { button, genericFunctional } from './functional';
import Key from './key.vue';
import List from './list.vue';
import NamedKey from './named-key.vue';
import NoEvents from './no-events.vue';
import One from './one.vue';
import PlainKey from './plain-key.vue';
import Plain from './plain.vue';
import Required from './required.vue';
import Table from './table.vue';
import Text from './text.vue';
import Two from './two.vue';

interface User {
	id: number;
	name: string;
}

const props = defineProps<{
	compact: boolean;
	kind: 'one' | 'two' | 'none';
	users: User[];
}>();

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
	<!-- the events that only one of the components has, or that they have with other values, take any handler -->
	<component :is="compact ? One : Two" @overflow-change="onCount" />
	<component :is="compact ? One : Two" @item-select="onText" />
	<component :is="compact ? One : NoEvents" @overflow-change="onCount" />
	<component :is="compact ? One : 'div'" @overflow-change="onCount" />
	<component :is="compact ? One : Text" @overflow-change="onText" />
	<component :is="{ one: One, two: Two, none: NoEvents }[props.kind]" @overflow-change="onCount" />
	<component v-for="(part, index) in [One, Two]" :is="part" :key="index" @overflow-change="onCount($event)" />
	<component :is="compact ? List : Plain" :items="users" @choose="onUser" @two-words="onUser" />
	<component :is="compact ? List : Plain" :items="users" @choose="chosen = $event" @count="onCount" />
	<component :is="compact ? Table : Plain" :items="users" @choose="onUser" />
	<component :is="compact ? List : undefined" :items="users" @choose="onUser" @tap="onUser" />

	<!-- an event that all of them have has its type, also where one is generic -->
	<component :is="compact ? Key : PlainKey" @close="event => event.key.trim()" />
	<component :is="compact ? Key : NamedKey" @close="event => event.key.trim()" />
	<!-- @vue-expect-error -->
	<component :is="compact ? Key : PlainKey" @close="onText" />
	<!-- @vue-expect-error -->
	<component :is="compact ? Key : NamedKey" @close="onText" />

	<!-- what depends on no type parameter has its type in a generic function, too -->
	<component :is="button" size="a" @pick="value => value.toFixed()" />
	<component :is="genericFunctional" :items="users" @ready="count => count.toFixed()" />
	<!-- @vue-expect-error -->
	<component :is="button" size="a" @pick="onText" />
	<!-- @vue-expect-error -->
	<component :is="genericFunctional" :items="users" @ready="onText" />

	<!-- alone, a generic component has the events of its items -->
	<List :items="users" @choose="onUser" />
	<component :is="List" :items="users" @choose="user => user.name.trim()" />
	<!-- @vue-expect-error -->
	<List :items="users" @choose="onText" />
	<!-- @vue-expect-error -->
	<component :is="compact ? List : Plain" :items="users" :label="1" />

	<!-- `defineEmits()` does not hide the required props -->
	<!-- @vue-expect-error -->
	<Required />
</template>
