import type { VNode } from 'vue';
import { exactType } from '../shared';
import GenericVapor from './GenericVapor.vue';
import GenericVdom from './GenericVdom.vue';
import Vapor from './Vapor.vue';
import Vdom from './Vdom.vue';

// how a consumer of the declarations tells a Vapor SFC from a VDOM one: a Vapor SFC does not render a VNode
type Kind<C> = C extends new(...args: any) => any ? 'vdom'
	: C extends (...args: any) => infer R ? [R] extends [VNode] ? 'vdom' : 'vapor'
	: never;

exactType({} as Kind<typeof Vdom>, 'vdom');
exactType({} as Kind<typeof GenericVdom>, 'vdom');
exactType({} as Kind<typeof Vapor>, 'vapor');
exactType({} as Kind<typeof GenericVapor>, 'vapor');
