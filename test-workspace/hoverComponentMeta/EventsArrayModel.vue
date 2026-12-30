<script setup lang="ts">
defineEmits(['two']);
defineModel<string>('fooBar');
defineModel<string>();
</script>
