import './Card.vue';
import { default as Card } from './Card.vue';
import type CardType from './Card.vue';

export { default as Renamed } from './Card.vue';
export * from './Card.vue';
export const load = () => import('./Card.vue');
export type Loaded = typeof import('./Card.vue');
export type Props = InstanceType<typeof Card | typeof CardType>['$props'];

// a path that does not lead to the file
export const text = './Card.vue';
