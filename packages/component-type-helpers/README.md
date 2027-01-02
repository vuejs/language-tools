# vue-component-type-helpers

<p>
  <a href="https://www.npmjs.com/package/vue-component-type-helpers"><img src="https://img.shields.io/npm/v/vue-component-type-helpers.svg?labelColor=18181B&color=1584FC" alt="NPM version"></a>
  <a href="https://github.com/vuejs/language-tools/blob/master/LICENSE"><img src="https://img.shields.io/github/license/vuejs/language-tools.svg?labelColor=18181B&color=1584FC" alt="License"></a>
</p>

Helper utilities for extracting types such as props, slots, attrs, emit, and exposed from Vue component types. No runtime dependencies; provides TypeScript type definitions only.

## Installation

```bash
npm install vue-component-type-helpers
```

## Type Helpers

### `ComponentProps<T>`

Extracts the props type of a component.

```typescript
import type { ComponentProps } from 'vue-component-type-helpers';
import MyComponent from './MyComponent.vue';

type Props = ComponentProps<typeof MyComponent>;
```

### `ComponentSlots<T>`

Extracts the slots type of a component.

```typescript
import type { ComponentSlots } from 'vue-component-type-helpers';
import MyComponent from './MyComponent.vue';

type Slots = ComponentSlots<typeof MyComponent>;
```

### `ComponentAttrs<T>`

Extracts the attrs type of a component.

```typescript
import type { ComponentAttrs } from 'vue-component-type-helpers';
import MyComponent from './MyComponent.vue';

type Attrs = ComponentAttrs<typeof MyComponent>;
```

### `ComponentEmit<T>`

Extracts the emit function type of a component.

```typescript
import type { ComponentEmit } from 'vue-component-type-helpers';
import MyComponent from './MyComponent.vue';

type Emit = ComponentEmit<typeof MyComponent>;
```

### `ComponentExposed<T>`

Extracts the instance type exposed via `defineExpose`.

```typescript
import type { ComponentExposed } from 'vue-component-type-helpers';
import MyComponent from './MyComponent.vue';

type Exposed = ComponentExposed<typeof MyComponent>;
```

### `ComponentFallthrough<T>` and `ComponentPropsWithFallthrough<T>`

A component of a Vue file passes the attributes it does not declare on to its root. `ComponentFallthrough` is the type of those attributes: the props of the root, of the root of that root, and so on, each optional. `ComponentPropsWithFallthrough` is the props of the component together with them, i.e. everything a template may write on the component.

```typescript
import type { ComponentFallthrough, ComponentPropsWithFallthrough } from 'vue-component-type-helpers';
import MyButton from './MyButton.vue'; // declares `label`, renders a `<button>`

type PassedOn = ComponentFallthrough<typeof MyButton>; // { type?: 'button' | 'submit' | 'reset'; disabled?: …; onClick?: …; … }
type All = ComponentPropsWithFallthrough<typeof MyButton>; // { label?: string } and the above
```

When one of several roots renders (`v-if` / `v-else` roots, `<component :is>`), the result is a union of what each of them takes. When several elements bind `$attrs`, a value must fit all of them. For a component that passes its attributes to nothing (several roots and no `$attrs`), and for one that does not say where they go (it reads them in its script, or is no Vue file), `ComponentFallthrough` is `{}`.

### `WithFallthrough<T, Attrs>`

The type of a component that is no Vue file does not say what its attributes fall through to, so a template may write any attribute and listener on it, also a misspelt one. `WithFallthrough` is the component with that said: `Attrs` are the props of the element or component that receives them. Without `Attrs`, nothing receives them.

```typescript
import type { ButtonHTMLAttributes } from 'vue';
import type { WithFallthrough } from 'vue-component-type-helpers';
import { LibButton } from 'some-library';

export const Button = LibButton as WithFallthrough<typeof LibButton, ButtonHTMLAttributes>;
```

```vue
<Button label="Save" type="submit" />
<Button labell="Save" /> <!-- error -->
<Button @clik="save" /> <!-- error -->
```

A Vue file with such a component as its root is checked the same way.

For the components that a library registers globally, declare those you use:

```typescript
declare module 'vue' {
  interface GlobalComponents {
    LibButton: WithFallthrough<typeof LibButton, ButtonHTMLAttributes>;
  }
}
```

## Example

Given the following component:

```vue
<!-- MyComponent.vue -->
<script setup lang="ts">
defineProps<{
  title: string;
  count?: number;
}>();

defineEmits<{
  update: [value: string];
  close: [];
}>();

defineSlots<{
  default(props: { item: string }): any;
  header(): any;
}>();

const internalState = ref(0);
defineExpose({
  reset: () => { internalState.value = 0; },
});
</script>
```

Using type helpers:

```typescript
import type { ComponentProps, ComponentSlots, ComponentEmit, ComponentExposed } from 'vue-component-type-helpers';
import MyComponent from './MyComponent.vue';

type Props = ComponentProps<typeof MyComponent>;
// { title: string; count?: number }

type Slots = ComponentSlots<typeof MyComponent>;
// { default(props: { item: string }): any; header(): any }

type Emit = ComponentEmit<typeof MyComponent>;
// { (e: 'update', value: string): void; (e: 'close'): void }

type Exposed = ComponentExposed<typeof MyComponent>;
// { reset: () => void }
```

## License

[MIT](https://github.com/vuejs/language-tools/blob/master/LICENSE) License
