import { defineComponent, h } from 'vue';
export default defineComponent({ setup: (_, { slots }) => () => h('div', slots.title?.()) });
