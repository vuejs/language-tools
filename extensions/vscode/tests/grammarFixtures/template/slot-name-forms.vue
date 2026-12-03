<template>
	<Comp v-slot:[a.b]="p" />
	<Comp v-slot:[a]b="p" />
	<Comp v-slot::a="p" />
	<Comp v-slot:@a="p" />
	<Comp v-slot:a.b="p" />
	<Comp v-slot:a:b.c.d="p" />
	<Comp v-slot:a#b="p" />
	<Comp v-slot="p" />
	<Comp #a.b="p" />
	<Comp #[a].b="p" />
	<Comp #a.[b.c]="p" />
</template>
