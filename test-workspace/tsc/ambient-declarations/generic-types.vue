<script setup lang="ts" generic="T extends { id: number }">
import { exactType } from '../shared';

const first = 1;

type Local = { item: T };

declare function find(item: T): Local;
declare function find(id: number): Local | undefined;
export declare const current: Local;

declare type Entries = Record<string, Local>;
declare interface Store {
	entries: Entries;
}
interface Store {
	size: number;
}

// @ts-expect-error
declare class LocalStore extends Missing {
	size: number;
}

const props = defineProps<{ entries: Entries }>();
const store: Store = { entries: props.entries, size: new LocalStore().size };

exactType(find(current.item), {} as Local);
exactType(find(first), {} as Local | undefined);
exactType(store.entries, {} as Record<string, Local>);
</script>

<template>
	<button @click="find(first)">{{ entries.a?.item.id.toFixed() }}</button>
</template>
