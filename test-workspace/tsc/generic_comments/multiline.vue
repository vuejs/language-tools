<script setup lang="ts" generic="
	T,
	U extends string, // c
">
defineProps<{ foo: T; bar: U }>();
</script>
