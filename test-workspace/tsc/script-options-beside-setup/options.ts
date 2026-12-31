import { defineComponent } from 'vue';

export const mixin = defineComponent({ props: { mixed: { type: Number, required: true } } });
export const common = {
	props: { spread: { type: String, required: true as const } },
	emits: { spreadEvent: (id: number) => id > 0 },
};
export const eventNames = ['any-name'];
