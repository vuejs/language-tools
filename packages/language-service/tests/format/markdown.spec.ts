import { defineFormatTest } from '../utils/format.ts';

// the text of a page is Markdown, where the indent of a line has a meaning
defineFormatTest({
	title: 'text of a VitePress page',
	languageId: 'markdown',
	input: `
# Title

- a
    - b

      c
1. d

Text\u0020\u0020
<b>text</b>

<div>
<Foo   a="b"  />
</div>
`,
});

defineFormatTest({
	title: 'script, styles and expressions of a VitePress page',
	languageId: 'markdown',
	input: `
---
title: Title
---

# {{ a   +   b }}

- \`<div>\`
    - <Foo   :a="a   &amp;&amp;   b" @click="a();   b()" />

\`\`\`ts
const   c = 1
\`\`\`

- in a list
    \`\`\`ts
    if (c) {
      run( )
    }
    \`\`\`

<<< @/snippet.js

<script   setup>
const a   = 1;
</script>

<style   scoped>
a { color: red }
</style>
`,
	output: `
---
title: Title
---

# {{ a + b }}

- \`<div>\`
    - <Foo   :a="a &amp;&amp; b" @click="a(); b()" />

\`\`\`ts
const   c = 1
\`\`\`

- in a list
    \`\`\`ts
    if (c) {
      run( )
    }
    \`\`\`

<<< @/snippet.js

<script   setup>
const a = 1;
</script>

<style   scoped>
a {
	color: red
}
</style>
`,
});
