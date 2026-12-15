import GBase from './lib/GBase.vue';
import GWrap from './lib/GWrap.vue';

// a generic component called as a function: what a consumer without the content mapper sees of its declaration
GWrap({ items: [1], label: 'x' });
// @ts-expect-error
GWrap({ items: [1], label: 1 });
// @ts-expect-error
GBase({ items: 1 });
