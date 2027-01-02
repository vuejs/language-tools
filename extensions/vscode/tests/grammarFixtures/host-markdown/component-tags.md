---
title: <MyComp> in the front matter is YAML
tagline: '<MyComp /> and <my-comp>'
---

<MyComp :a="b" />

<my-comp>
  Text <Foo.Bar /> and <component :is="c" />
</my-comp>
<Transition><keep-alive><Teleport to="body" /></keep-alive></Transition>
<Div /> <DIV /> <clippath /> <clipPath /> <div /> <slot /> <template />

<MultiLine
  :a="b"
/>

Text <Badge type="tip" text="new" /> and <span>native</span>.
<RouterLink to="/">a paragraph line</RouterLink>

## Title <Badge text="h" />

| a | b |
| - | - |
| <Badge /> | <span>x</span> |

<div class="demo">

  <IndentedDemo />

</div>

- item <Badge />
- <el-button>a paragraph</el-button> **b**
- <Badge text="x" /> an HTML line in a list item

> quote <Badge />
> <Quoted /> an HTML line in a quote

<https://vuejs.org> <me@example.com>

`<InlineCode />` <span title="<InAttribute />">x</span> <!-- <InComment /> -->

    <IndentedCode />

```html
<InFence />
```

<div v-pre><InVPre /></div>
<MyComp v-pre>{{ raw }}</MyComp>

<script setup>
const a = ref<Foo>()
</script>
