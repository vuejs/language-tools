<script setup lang="ts">
import EventsArray from './EventsArray.vue';
import EventsArrayModel from './EventsArrayModel.vue';
import EventsBesideModel from './EventsBesideModel.vue';
import EventsBesideSetup from './EventsBesideSetup.vue';
import EventsBesideSetupObject from './EventsBesideSetupObject.vue';
import EventsCall from './EventsCall.vue';
import EventsGeneric from './EventsGeneric.vue';
import EventsOptionsArray from './EventsOptionsArray.vue';
import EventsOptionsVariable from './EventsOptionsVariable.vue';
import EventsProperty from './EventsProperty.vue';
import EventsRuntime from './EventsRuntime.vue';
import EventsVariable from './EventsVariable.vue';
</script>

<template>
	<EventsCall @foo-bar="" @two="" @unknown="" />
	<EventsGeneric :value="1" @foo-bar="" />
	<EventsRuntime @foo-bar="" />
	<EventsProperty @foo-bar="" />
	<EventsArray @foo-bar="" />
	<EventsArrayModel @update:foo-bar="" @update:model-value="" />
	<EventsOptionsArray @foo-bar="" />
	<EventsVariable @foo-bar="" />
	<EventsOptionsVariable @foo-bar="" @two="" />
	<EventsBesideSetup @foo-bar="" />
	<EventsBesideSetupObject @foo-bar="" />
	<EventsBesideModel @foo-bar="" />
</template>
