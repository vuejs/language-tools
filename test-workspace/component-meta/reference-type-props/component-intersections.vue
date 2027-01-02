<script setup lang="ts">
declare const key: unique symbol;

defineProps<{
	size: 'sm' | 'lg' | (string & {});
	id: string & { __brand: 'id' };
	count: number & {};
	path: `/${string}` & { __brand: 'path' };
	code: Uppercase<string> & { __brand: 'code' };
	symbol: typeof key & { __brand: 'symbol' };
	item: { a: string } & { b: number };
	target: object & { b: number };
}>();
</script>
