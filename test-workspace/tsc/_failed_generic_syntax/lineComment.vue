<!-- A valid `generic` attribute that ends in a line comment. -->
<script setup lang="ts" generic="T extends string // the type of foo">
defineProps<{ foo: T }>();
</script>
