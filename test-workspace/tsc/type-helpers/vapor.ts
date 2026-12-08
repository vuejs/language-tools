import type {
	ComponentAttrs,
	ComponentEmit,
	ComponentExposed,
	ComponentProps,
	ComponentSlots,
} from 'vue-component-type-helpers';
import { exactType } from '../shared';
import VaporChild from './vapor-child.vue';
import VdomLookalike from './vdom-lookalike.vue';

// a Vapor component's instance keeps its slots, emit and exposed members under other names than a VDOM one
exactType({} as ComponentProps<typeof VaporChild>['msg'], {} as string);
exactType({} as keyof ComponentSlots<typeof VaporChild>, {} as 'default' | 'title');
exactType({} as Parameters<ComponentSlots<typeof VaporChild>['default']>[0], {} as { x: number });
exactType({} as Parameters<NonNullable<ComponentSlots<typeof VaporChild>['title']>>[0], {} as { y: string });
declare const emit: ComponentEmit<typeof VaporChild>;
emit('ping', 1);
// @ts-expect-error
emit('ping', '1');
exactType({} as ComponentExposed<typeof VaporChild>, {} as { focus: () => void });
exactType({} as ComponentAttrs<typeof VaporChild>, {} as Record<string, any>);

// only Vue's `vapor: true` marks an instance as Vapor
exactType({} as Parameters<ComponentSlots<typeof VdomLookalike>['default']>[0], {} as { x: number });
declare const lookalikeEmit: ComponentEmit<typeof VdomLookalike>;
lookalikeEmit('ping', 1);
exactType({} as ComponentExposed<typeof VdomLookalike>['exposeProxy'], {} as number);
