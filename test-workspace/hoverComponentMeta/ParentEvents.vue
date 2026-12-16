<script setup lang="ts">
import EventsCall from './EventsCall.vue';
import EventsGeneric from './EventsGeneric.vue';
import EventsProperty from './EventsProperty.vue';
import EventsRuntime from './EventsRuntime.vue';
</script>

<template>
	<EventsCall @foo-bar="" @two="" @unknown="" />
	<EventsGeneric :value="1" @foo-bar="" />
	<EventsRuntime @foo-bar="" />
	<EventsProperty @foo-bar="" />
</template>
