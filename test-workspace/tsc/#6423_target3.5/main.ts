import type { VNode } from 'vue';
import { exactType } from '../shared';
import GenericVapor from './GenericVapor.vue';
import Vapor from './Vapor.vue';

// Vue 3.5 has no Vapor: its compiler ignores `vapor`, so the SFC is a VDOM component that renders a VNode
type Kind<C> = C extends new(...args: any) => any ? 'vdom'
	: C extends (...args: any) => infer R ? [R] extends [VNode] ? 'vdom' : 'vapor'
	: never;

exactType({} as Kind<typeof Vapor>, 'vdom');
exactType({} as Kind<typeof GenericVapor>, 'vdom');
