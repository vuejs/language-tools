import type { VaporComponentInstance } from 'vue';
import { exactType } from '../shared';
import TemplateVapor from './TemplateVapor.vue';
import Vapor from './Vapor.vue';

// Vue before 3.6 has no Vapor: its compiler makes these SFCs VDOM components
type Kind<C> = C extends abstract new(...args: any) => infer I
	? [I] extends [VaporComponentInstance<any, any, any, any, any, any>] ? 'vapor' : 'vdom'
	: 'vdom';

exactType({} as Kind<typeof Vapor>, 'vdom');
exactType({} as Kind<typeof TemplateVapor>, 'vdom');
