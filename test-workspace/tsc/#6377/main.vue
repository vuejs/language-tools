<script setup lang="ts">
const stream = new MediaStream();
const property = 'srcObject';
const attribute = 'src';
</script>

<template>
	<video :srcObject.prop="stream" :src.attr="'/video.mp4'" controls />
	<video .srcObject="stream" />
	<video :src-object.camel.prop="stream" />
	<video :[property].prop="stream" />
	<video :[attribute].attr="'/video.mp4'" />
	<!-- @vue-expect-error -->
	<video :[property].prop="123" />
	<!-- @vue-expect-error -->
	<video :srcObject.prop="123" />
	<!-- @vue-expect-error -->
	<video :unknownProperty.prop="stream" />
	<!-- @vue-expect-error -->
	<video :srcObject.attr="stream" />
	<!-- @vue-expect-error -->
	<video :src="123" />
	<a :text.prop="'video.mp4'" />
	<svg :tabIndex.prop="0">
		<!-- @vue-expect-error -->
		<a :text.prop="'video.mp4'" />
	</svg>
</template>
