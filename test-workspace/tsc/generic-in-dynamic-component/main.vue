<script setup lang="ts">
import { ref } from 'vue';
import { functional, functionalList, genericFunctional, overloaded } from './functional';
import List from './list.vue';
import Names from './names.vue';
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
	<!-- the type argument is not inferred from `items` here: the events take a handler of any type -->
	<component :is="compact ? List : Plain" :items="users" @choose="onUser" />
	<component :is="compact ? Plain : List" :items="users" @choose="user => onUser(user)" />
	<component :is="compact ? List : Plain" :items="users" @choose="chosen = $event" />
	<component :is="compact ? List : Plain" :items="users" @two-words="onUser" />
	<component :is="compact ? List : Plain" :items="users" @count="onCount" />
	<component :is="compact ? Table : Plain" :items="users" @choose="onUser" />
	<component :is="compact ? Table : Plain" :items="users" @count="value => value.toFixed()" />
	<component :is="compact ? List : Table" :items="users" @choose="onUser" />
	<component :is="compact ? List : undefined" :items="users" @choose="onUser" @tap="onUser" />
	<component :is="compact ? List : functional" :items="users" @choose="onUser" />
	<component :is="compact ? genericFunctional : Plain" :items="users" @choose="onUser" />
	<component :is="genericFunctional" :items="users" @choose="onUser" />

	<!-- what the other component declares is still checked -->
	<!-- @vue-expect-error -->
	<component :is="compact ? List : Plain" :items="users" @count="onText" />
	<!-- @vue-expect-error -->
	<component :is="compact ? List : Plain" :items="users" :label="1" />

	<!-- alone, the events have the type of the items -->
	<List :items="users" @choose="onUser" />
	<component :is="List" :items="users" @choose="user => user.name.trim()" />
	<!-- @vue-expect-error -->
	<List :items="users" @choose="onText" />
	<!-- @vue-expect-error -->
	<component :is="List" :items="users" @choose="onText" />
	<!-- @vue-expect-error -->
	<Required />

	<!-- a generic function infers its type parameters like a `.vue` component -->
	<functionalList :items="users" @ready="onCount" @choose="onUser" @update:model-value="item => item.name.trim()" />
	<functionalList :items="users" @move="(index, item) => onCount(index) && onUser(item)" v-slot="{ item }">
		{{ item.name.trim() }}
	</functionalList>
	<overloaded :item="users[0]!" :format="item => item.name.trim()" />
	<!-- @vue-expect-error -->
	<functionalList :items="users" @ready="onText" />
	<!-- @vue-expect-error -->
	<functionalList :items="users" @ready="count => count.trim()" />
	<!-- @vue-expect-error -->
	<component :is="functionalList" :items="users" @choose="onText" />
	<functionalList :items="users" v-slot="{ item }">
		<!-- @vue-expect-error -->
		{{ item.unknown }}
	</functionalList>

	<!-- of several, what does not depend on a type parameter is still checked -->
	<component :is="compact ? functionalList : genericFunctional" :items="users" @choose="onUser" />
	<component :is="compact ? Table : List" :items="users" @choose="onUser" />
	<!-- @vue-expect-error -->
	<component :is="compact ? Table : Names" @count="onText" />
</template>
