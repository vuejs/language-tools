<template>
	<Comp>
		<template #default="slotProps">{{ slotProps }}</template>
		<template v-slot:header>Header</template>
	</Comp>
	<div #default></div>
	<div #default="args"></div>
	<div #></div>
	<div #="args"></div>
</template>
