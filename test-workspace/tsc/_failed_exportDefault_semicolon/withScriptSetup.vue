<script lang="ts">
export default { inheritAttrs: false } export const a = 1;
</script>

<script setup lang="ts">
defineProps<{ foo: string }>();
</script>
