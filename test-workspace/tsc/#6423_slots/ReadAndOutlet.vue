<template vapor>
	<div v-if="$slots.title">
		<slot name="title" :n="1" />
	</div>
</template>
