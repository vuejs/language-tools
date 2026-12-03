<script setup lang="ts">
const color = 'red';
const theme = { size: 12 };
</script>

<style>
.title {
	color: v-bind(color);
	font-size: v-bind('theme.size + "px"');
	margin: v-bind("theme.size + 'px'");
}
</style>

<style scoped lang="scss">
.title {
	color: v-bind(color);
}
</style>
