const { defineComponent } = require('vue');

module.exports = defineComponent({
	props: { msg: { type: String, required: true } },
});
