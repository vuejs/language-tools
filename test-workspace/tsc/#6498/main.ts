import { exactType } from '../shared';
import comp from './comp.vue';

// a type parameter with a default, in an emit of the component: `ReturnType` was `any`
exactType({} as unknown extends ReturnType<typeof comp> ? 'any' : 'VNode', 'VNode');
