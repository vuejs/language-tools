import { createVaporApp, type VaporComponentInstance } from 'vue';
import { exactType } from '../shared';
import MixedVapor from './MixedVapor.vue';
import OptionScriptOnly from './OptionScriptOnly.vue';
import OptionVapor from './OptionVapor.vue';
import TemplateOnlyVapor from './TemplateOnlyVapor.vue';
import TemplateVapor from './TemplateVapor.vue';
import Vapor from './Vapor.vue';
import Vdom from './Vdom.vue';

// a Vapor SFC is typed by Vue's own Vapor component type, whose instance is a `VaporComponentInstance`, in every
// form Vue's compiler makes Vapor: `vapor` on <script setup> or on <template>, the `vapor` option, and a <script>
// beside a <script setup vapor>; a SFC with only a normal <script> is never Vapor
type Kind<C> = C extends abstract new(...args: any) => infer I
	? [I] extends [VaporComponentInstance<any, any, any, any, any, any>] ? 'vapor' : 'vdom'
	: 'vdom';

exactType({} as Kind<typeof Vdom>, 'vdom');
exactType({} as Kind<typeof Vapor>, 'vapor');
exactType({} as Kind<typeof TemplateVapor>, 'vapor');
exactType({} as Kind<typeof TemplateOnlyVapor>, 'vapor');
exactType({} as Kind<typeof MixedVapor>, 'vapor');
exactType({} as Kind<typeof OptionVapor>, 'vapor');
exactType({} as Kind<typeof OptionScriptOnly>, 'vdom');

createVaporApp(Vapor, { count: 1 });
createVaporApp(TemplateVapor, { count: 1 });
createVaporApp(TemplateOnlyVapor);
// @ts-expect-error
createVaporApp(Vapor, { count: '1' });
