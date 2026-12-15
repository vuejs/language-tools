<script setup lang="ts">
import InnerAttrs from './inner-attrs.vue';
import IsTagsDeclared from './is-tags-declared.vue';
import IsTags from './is-tags.vue';
import IsWithComponent from './is-with-component.vue';
import RootAndReceiver from './root-and-receiver.vue';
import TwoReceivers from './two-receivers.vue';
import TwoRootsAttrs from './two-roots-attrs.vue';
import TwoRoots from './two-roots.vue';
import VIfComponentRoot from './v-if-component-root.vue';
import VIfRoots from './v-if-roots.vue';

function onClick(_e: MouseEvent) {}
</script>

<template>
	<!-- @vue-expect-error several roots: Vue passes the attributes to none of them -->
	<TwoRoots disabled />
	<!-- @vue-expect-error -->
	<TwoRoots nope="1" />

	<TwoRootsAttrs disabled />
	<!-- @vue-expect-error -->
	<TwoRootsAttrs :disabled="{}" />
	<!-- @vue-expect-error only the element that binds `$attrs` receives them -->
	<TwoRootsAttrs href="x" />

	<InnerAttrs disabled />
	<!-- @vue-expect-error -->
	<InnerAttrs :disabled="{}" />
	<!-- @vue-expect-error -->
	<InnerAttrs nope="x" />

	<VIfRoots href="x" />
	<VIfRoots disabled />
	<!-- one of the branches renders: a value fits when a branch that declares the name takes it -->
	<VIfRoots type="text/html" />
	<VIfRoots type="submit" />
	<!-- @vue-expect-error -->
	<VIfRoots :type="1" />
	<!-- @vue-expect-error -->
	<VIfRoots nope="x" />

	<VIfComponentRoot replace />
	<VIfComponentRoot disabled />
	<!-- @vue-expect-error -->
	<VIfComponentRoot :replace="'x'" />
	<!-- @vue-expect-error -->
	<VIfComponentRoot :disabled="{}" />
	<!-- @vue-expect-error -->
	<VIfComponentRoot nope="x" />

	<IsTags href="x" />
	<IsTags disabled />
	<IsTags type="text/html" />
	<IsTags type="submit" />
	<!-- @vue-expect-error -->
	<IsTags :type="1" />
	<!-- @vue-expect-error -->
	<IsTags nope="x" />

	<TwoReceivers href="x" />
	<TwoReceivers disabled />
	<!-- @vue-expect-error both elements receive the attributes: a value must fit both -->
	<TwoReceivers type="text/html" />
	<TwoReceivers type="submit" />
	<!-- @vue-expect-error -->
	<TwoReceivers nope="x" />

	<RootAndReceiver type="submit" />
	<!-- @vue-expect-error -->
	<RootAndReceiver :disabled="{}" />
	<!-- @vue-expect-error -->
	<RootAndReceiver nope="x" />
	<!-- @vue-expect-error -->
	<RootAndReceiver :type="1" />

	<!-- @vue-expect-error -->
	<IsTagsDeclared :disabled="'x'" />
	<!-- @vue-expect-error -->
	<IsTagsDeclared class="c" :disabled="'x'" />
	<IsTagsDeclared v-bind="{ disabled: 'x' }" />

	<IsWithComponent href="x" to="/" @click="onClick" />
	<!-- @vue-expect-error no member takes it: the component member falls through to an `<a>` -->
	<IsWithComponent anything="x" />
	<!-- @vue-expect-error -->
	<IsWithComponent :href="1" />
	<IsWithComponent v-bind="{ replace: 'x' }" />
	<IsWithComponent v-bind="{ to: 1 }" />
	<IsWithComponent v-bind="{ href: 1, anything: 'x' }" />
</template>
