<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { exactType } from '../shared';
import AssertedSlots from './asserted-slots.vue';
import Call from './call.vue';
import ObjectOptions from './object.vue';

const object = useTemplateRef('object');
const call = useTemplateRef('call');
exactType(object.value!.count, {} as number);
exactType(call.value!.count, {} as number);
</script>

<template>
	<ObjectOptions ref="object" foo="a" @bar="value => exactType(value, {} as number)" />
	<Call ref="call" foo="a" @bar="value => exactType(value, {} as number)" />
	<!-- a component of any props, as it is asserted -->
	<AssertedSlots :foo="1" />
</template>
