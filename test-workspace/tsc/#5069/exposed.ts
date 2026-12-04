import Main from './main.vue';
import Obj from './object.vue';

// a parent still sees only the exposed keys
declare const main: InstanceType<typeof Main>;
declare const obj: InstanceType<typeof Obj>;
main.msg;
// @ts-expect-error
main.msg2;
obj.msg;
// @ts-expect-error
obj.msg2;
