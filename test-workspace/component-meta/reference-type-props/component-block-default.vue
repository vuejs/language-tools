<script setup lang="ts">
withDefaults(defineProps<{ expression?: number[]; returned?: number[]; statements?: number[]; method?: number[]; functionExpression?: number[] }>(), {
	expression: () => [1],
	returned: () => {
		return [2];
	},
	statements: () => {
		const value = [3];
		return value;
	},
	method() {
		return [4];
	},
	functionExpression: function () {
		return [5];
	},
});
defineModel<number[]>('model', {
	default() {
		return [6];
	},
});
</script>
