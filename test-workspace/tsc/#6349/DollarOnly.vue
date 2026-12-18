<template>
	<slot name="title" />
	<component :is="$slots.icon" />
</template>
