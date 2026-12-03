<template>
  <div
    v-pre
  >
    {{ raw }}
  </div>
  <pre
    v-pre
    :class="raw"
  >{{ raw }}</pre>
  <div
    :class="raw"
    v-pre
  >
    <div>{{ raw }}</div>
    {{ raw }}
  </div>
  <img
    v-pre
    :src="raw"
  >
  <div
    v-pre
  />
  <p>{{ compiled }}</p>
</template>
