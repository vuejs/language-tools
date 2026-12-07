import { exactType } from '../shared';
import child from './child.vue';
import expose from './expose.vue';

// the branches of `findComponent` in @vue/test-utils
type Found<T extends (...args: any) => any> = unknown extends ReturnType<T> ? 'DOMWrapper'
	: '__ctx' extends keyof ReturnType<T> ? 'VueWrapper'
	: 'DOMWrapper';

exactType({} as Found<typeof child>, 'VueWrapper');
exactType({} as Found<typeof expose>, 'VueWrapper');
