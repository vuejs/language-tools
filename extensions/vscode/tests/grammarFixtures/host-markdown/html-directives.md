# VitePress page

<script setup>
import { ref } from 'vue'
const count = ref(0)
</script>

The count is: {{ count }}

<button v-if="count > 0" :class="{ on: count }" @click="count++">Increment {{ count * 2 }}</button>

<div
  v-for="item in items"
  :key="item.id">
  {{ item.name }}
</div>

<MyComp #default="{ a }" v-bind:b.prop="c" />

<style module>
.a { color: red }
</style>
