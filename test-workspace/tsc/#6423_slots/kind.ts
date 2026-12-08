import type { VaporComponentInstance } from 'vue';
import { exactType } from '../shared';
import DefineSlots from './DefineSlots.vue';
import DollarOnly from './DollarOnly.vue';
import Dynamic from './Dynamic.vue';
import DynamicRead from './DynamicRead.vue';
import Forward from './Forward.vue';
import GenericDefine from './GenericDefine.vue';
import NoSlots from './NoSlots.vue';
import ReadAndOutlet from './ReadAndOutlet.vue';
import Recursive from './Recursive.vue';
import SetupNoTemplate from './SetupNoTemplate.vue';
import TemplateOnly from './TemplateOnly.vue';
import UseSlots from './UseSlots.vue';

// the components of main.vue are Vapor components, but the generic ones, which stay functions
type Kind<C> = C extends abstract new(...args: any) => infer I
	? [I] extends [VaporComponentInstance<any, any, any, any, any, any>] ? 'vapor' : 'vdom'
	: 'function';

exactType({} as Kind<typeof DefineSlots>, 'vapor');
exactType({} as Kind<typeof DollarOnly>, 'vapor');
exactType({} as Kind<typeof Dynamic>, 'vapor');
exactType({} as Kind<typeof DynamicRead>, 'vapor');
exactType({} as Kind<typeof Forward>, 'vapor');
exactType({} as Kind<typeof NoSlots>, 'vapor');
exactType({} as Kind<typeof ReadAndOutlet>, 'vapor');
exactType({} as Kind<typeof Recursive>, 'vapor');
exactType({} as Kind<typeof SetupNoTemplate>, 'vapor');
exactType({} as Kind<typeof TemplateOnly>, 'vapor');
exactType({} as Kind<typeof UseSlots>, 'vapor');
exactType({} as Kind<typeof GenericDefine>, 'function');
