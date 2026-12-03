<template>
  <p title="&amp; &lt; &copy; &#123; &#x7B;" :a="'&amp;'" b='&quot;'>x</p>
  <p title="&bogus; &amp-x; &ampx; &">x</p>
  <p title="&amp" a="&copy" b="&not">x</p>
  <p title="&amp b" a="&copy." b="&amp)">x</p>
  <p title="&amp=" a="&copy=b" b="&amp=&amp">x</p>
  <p title="&ampx" a="&copy1" b="&noti" c="&not=">x</p>
  <p title=&amp d=&amp;>x</p>
</template>
