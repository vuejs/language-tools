<script setup lang="ts">
import Alias from './alias.vue';
import BindsAttrs from './binds-attrs.vue';
import GenericAlias from './generic-alias.vue';
import GenericIs from './generic-is.vue';
import GenericIsUnion from './generic-is-union.vue';
import GenericName from './generic-name.vue';
import GenericReexported from './generic-reexported.vue';
import IsComputed from './is-computed.vue';
import IsUnion from './is-union.vue';
import Name from './name.vue';
import NotRoot from './not-root.vue';
import Reexported from './reexported.vue';
import RootAndBinding from './root-and-binding.vue';
</script>

<template>
	<!-- Each of these is one of its own roots, in a way that the path of an import does not show; the other root is
	`needs.vue`: it requires `label`, and passes the rest to its `<a>`. -->
	<Alias :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<Alias :depth="1" />
	<!-- @vue-expect-error -->
	<Alias :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<Alias :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<Alias :depth="1" :label="1" />
	<!-- @vue-expect-error -->
	<Alias :depth="1" label="x" nope="x" />

	<Name :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<Name :depth="1" />
	<!-- @vue-expect-error -->
	<Name :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<Name :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<Name :depth="1" :label="1" />
	<!-- @vue-expect-error -->
	<Name :depth="1" label="x" nope="x" />

	<Reexported :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<Reexported :depth="1" />
	<!-- @vue-expect-error -->
	<Reexported :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<Reexported :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<Reexported :depth="1" :label="1" />
	<!-- @vue-expect-error -->
	<Reexported :depth="1" label="x" nope="x" />

	<IsUnion :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<IsUnion :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<IsUnion :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<IsUnion :depth="1" :label="1" />
	<!-- @vue-expect-error -->
	<IsUnion :depth="1" label="x" nope="x" />

	<IsComputed :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<IsComputed :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<IsComputed :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<IsComputed :depth="1" :label="1" />
	<!-- @vue-expect-error -->
	<IsComputed :depth="1" label="x" nope="x" />

	<GenericAlias item="a" :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericAlias item="a" :depth="1" />
	<!-- @vue-expect-error -->
	<GenericAlias item="a" :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericAlias item="a" :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<GenericAlias item="a" :depth="1" :label="1" />
	<!-- @vue-expect-error -->
	<GenericAlias item="a" :depth="1" label="x" nope="x" />

	<GenericName item="a" :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericName item="a" :depth="1" />
	<!-- @vue-expect-error -->
	<GenericName item="a" :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericName item="a" :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<GenericName item="a" :depth="1" :label="1" />
	<!-- @vue-expect-error -->
	<GenericName item="a" :depth="1" label="x" nope="x" />

	<GenericReexported item="a" :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericReexported item="a" :depth="1" />
	<!-- @vue-expect-error -->
	<GenericReexported item="a" :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericReexported item="a" :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<GenericReexported item="a" :depth="1" :label="1" />
	<!-- @vue-expect-error -->
	<GenericReexported item="a" :depth="1" label="x" nope="x" />

	<GenericIs item="a" :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericIs item="a" :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericIs item="a" :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<GenericIs item="a" :depth="1" :label="1" />
	<!-- @vue-expect-error -->
	<GenericIs item="a" :depth="1" label="x" nope="x" />

	<GenericIsUnion item="a" :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericIsUnion item="a" :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<GenericIsUnion item="a" :depth="1" label="x" nope="x" />

	<BindsAttrs :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<BindsAttrs :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<BindsAttrs :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<BindsAttrs :depth="1" label="x" nope="x" />

	<RootAndBinding :depth="1" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<RootAndBinding :depth="'x'" label="x" href="/x" />
	<!-- @vue-expect-error -->
	<RootAndBinding :depth="1" label="x" :href="1" />
	<!-- @vue-expect-error -->
	<RootAndBinding :depth="1" label="x" nope="x" />

	<NotRoot item="a" :depth="1" type="submit" />
	<!-- @vue-expect-error -->
	<NotRoot item="a" :depth="1" :type="1" />
	<!-- @vue-expect-error -->
	<NotRoot item="a" :depth="1" nope="x" />
</template>
