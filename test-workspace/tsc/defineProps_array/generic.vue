<script setup lang="ts" generic="T">
defineProps(['fooBar']);
defineEmits<{ foo: [value: T] }>();
</script>
