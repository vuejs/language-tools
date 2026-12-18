<script setup lang="ts">
import EventsArray from './EventsArray.vue';
import EventsCall from './EventsCall.vue';
import EventsGeneric from './EventsGeneric.vue';
import EventsOptionsArray from './EventsOptionsArray.vue';
import EventsProperty from './EventsProperty.vue';
import EventsRuntime from './EventsRuntime.vue';
</script>

<template>
	<EventsCall @foo-bar="" @two="" @unknown="" />
	<EventsGeneric :value="1" @foo-bar="" />
	<EventsRuntime @foo-bar="" />
	<EventsProperty @foo-bar="" />
	<EventsArray @foo-bar="" />
	<EventsOptionsArray @foo-bar="" />
</template>
