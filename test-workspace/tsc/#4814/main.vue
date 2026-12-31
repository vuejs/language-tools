<script setup lang="ts">
import { exactType } from '../shared';
import LinkOrActionGeneric from './link-or-action-generic.vue';
import LinkOrActionJs from './link-or-action-js.vue';
import LinkOrActionRuntime from './link-or-action-runtime.vue';
import LinkOrActionSetProps from './link-or-action-set-props.vue';
import LinkOrAction from './link-or-action.vue';
import LinkOrSpanRuntime from './link-or-span-runtime.vue';
import LinkOrSpan from './link-or-span.vue';
import NeverProps from './never-props.vue';
import Transition from './transition.vue';
import UnresolvedRoot from './unresolved-root.vue';
import WrapsEither from './wraps-either.vue';
</script>

<template>
	<!-- the props of any component that `:is` may be -->
	<Transition mode="out-in" name="fade" />
	<Transition group tag="ul" move-class="move" name="fade" />
	<!-- @vue-expect-error -->
	<Transition :tag="1" />
	<!-- @vue-expect-error -->
	<Transition mode="unknown" />
	<!-- @vue-expect-error -->
	<Transition unknown="1" />

	<LinkOrAction link href="/" :size="1" @visit="url => exactType(url, {} as string)" />
	<LinkOrAction command="save" size="small" />
	<!-- @vue-expect-error -->
	<LinkOrAction :href="1" />
	<!-- @vue-expect-error -->
	<LinkOrAction unknown="1" />

	<LinkOrActionGeneric link href="/" :size="1" @visit="url => exactType(url, {} as string)" />
	<LinkOrActionGeneric command="save" size="small" />
	<!-- @vue-expect-error -->
	<LinkOrActionGeneric :href="1" />
	<!-- @vue-expect-error -->
	<LinkOrActionGeneric unknown="1" />

	<LinkOrActionRuntime link href="/" :size="1" @visit="url => exactType(url, {} as string)" />
	<LinkOrActionRuntime command="save" size="small" />
	<!-- @vue-expect-error -->
	<LinkOrActionRuntime :href="1" />
	<!-- @vue-expect-error -->
	<LinkOrActionRuntime unknown="1" />

	<LinkOrActionJs link href="/" :size="1" @visit="url => exactType(url, {} as string)" />
	<LinkOrActionJs command="save" size="small" />
	<!-- @vue-expect-error -->
	<LinkOrActionJs :href="1" />
	<!-- @vue-expect-error -->
	<LinkOrActionJs unknown="1" />

	<LinkOrActionSetProps href="/" :size="1" />
	<LinkOrActionSetProps command="save" size="small" />
	<!-- @vue-expect-error -->
	<LinkOrActionSetProps :href="1" />
	<!-- @vue-expect-error -->
	<LinkOrActionSetProps unknown="1" />

	<LinkOrSpan href="/" @visit="url => exactType(url, {} as string)" />
	<!-- @vue-expect-error -->
	<LinkOrSpan :href="1" />
	<!-- @vue-expect-error -->
	<LinkOrSpan unknown="1" />

	<LinkOrSpanRuntime href="/" @visit="url => exactType(url, {} as string)" />
	<!-- @vue-expect-error -->
	<LinkOrSpanRuntime :href="1" />
	<!-- @vue-expect-error -->
	<LinkOrSpanRuntime unknown="1" />

	<!-- the props of any member of the union that the root declares -->
	<WrapsEither kind="link" href="/" />
	<WrapsEither kind="action" command="save" />
	<!-- @vue-expect-error -->
	<WrapsEither :command="1" />
	<!-- @vue-expect-error -->
	<WrapsEither unknown="1" />

	<!-- the declared props stay where the root has no type to give -->
	<NeverProps label="" />
	<!-- @vue-expect-error -->
	<NeverProps :label="1" />
	<!-- @vue-expect-error -->
	<NeverProps unknown="1" />

	<UnresolvedRoot label="" />
	<!-- @vue-expect-error -->
	<UnresolvedRoot :label="1" />
	<!-- @vue-expect-error -->
	<UnresolvedRoot unknown="1" />
</template>
