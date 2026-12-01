<script setup generic="T"></script>

<script setup lang="ts" generic="T extends Record<string, string>, V extends Map<T, string>">
defineProps<{ value: T; map: V }>();
</script>

<script setup lang="ts" generic="T = string, in out U extends keyof T">
defineProps<{ value: T; key: U }>();
</script>
