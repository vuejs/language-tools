<template vapor>
	<slot name="title" />
	<component :is="$slots.icon" />
</template>
