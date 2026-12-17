// The live example at the top of the welcome page. `Vue` is the global build, loaded after this file.
const initial = [
	'<h3>Hello, {{ name }}!</h3>',
	'',
	'<input v-model="name">',
	'',
	'<button @click="count++">',
	'  Clicked {{ count }} times',
	'</button>',
].join('\n');
const code = document.getElementById('code');
const paint = document.getElementById('paint');
const hint = document.getElementById('hint');
const greet = document.getElementById('greet');
const who = document.getElementById('who');
code.value = initial;

// Colors the template: tags, attributes, strings, and the values inside {{ }}.
function highlight(source) {
	return source
		.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
		.replace(
			/(&lt;[/]?)([a-zA-Z][a-zA-Z0-9-]*)|([@:]?[a-zA-Z][a-zA-Z-]*)=("[^"]*")|{{([^}]*)}}/g,
			(all, open, tag, attribute, string, inner) =>
				tag
					? open + '<b class="t">' + tag + '</b>'
					: attribute
					? '<b class="a">' + attribute + '</b>=<b class="s">' + string + '</b>'
					: '<b class="m">{{</b>'
						+ inner.replace(/&?[a-zA-Z_]+;?/g, word =>
							word[0] === '&' ? word : '<b class="v" data-v="' + word + '">' + word + '</b>')
						+ '<b class="m">}}</b>',
		);
}
function repaint() {
	paint.innerHTML = highlight(code.value) + '\n';
}
code.addEventListener('scroll', () => {
	paint.style.transform = 'translate(' + -code.scrollLeft + 'px,' + -code.scrollTop + 'px)';
});
repaint();

// Shows a value travelling from the code that names it to the place that displays it.
function flow(name) {
	const result = document.querySelector('.pane.result');
	for (const token of paint.querySelectorAll('[data-v="' + name + '"]')) {
		token.classList.add('hot');
		setTimeout(() => token.classList.remove('hot'), 600);
		if (calm) {
			continue;
		}
		const from = token.getBoundingClientRect();
		const to = result.getBoundingClientRect();
		const beam = document.createElement('i');
		beam.className = 'beam';
		document.body.append(beam);
		beam.animate([
			{
				transform: 'translate(' + (from.left + from.width / 2) + 'px,' + (from.top + from.height / 2) + 'px)',
				opacity: 1,
			},
			{ transform: 'translate(' + (to.left + 60) + 'px,' + (to.top + 90) + 'px) scale(0.3)', opacity: 0 },
		], { duration: 520, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' }).onfinish = () => beam.remove();
	}
	result.classList.add('hot');
	setTimeout(() => result.classList.remove('hot'), 600);
}

let greeted = false;
function startPlayground() {
	const state = Vue.reactive({ name: 'world', count: 0 });
	let app;
	function render() {
		repaint();
		let compiled;
		try {
			compiled = Vue.compile(code.value);
		}
		catch {
			hint.textContent = 'Not valid yet. Keep typing, the last working version stays on the right.';
			return;
		}
		const next = Vue.createApp({ render: compiled, setup: () => Vue.toRefs(state) });
		next.config.errorHandler = () => {
			hint.textContent = 'That name does not exist here. Try name or count.';
		};
		hint.textContent = '';
		app?.unmount();
		app = next;
		app.mount('#app');
	}
	code.addEventListener('input', render);
	render();

	// The current value of each ref, beside its declaration.
	const show = (ref, value) => {
		const badge = document.getElementById('now-' + ref);
		badge.textContent = JSON.stringify(value);
		badge.classList.add('hot');
		setTimeout(() => badge.classList.remove('hot'), 600);
	};
	show('name', state.name);
	show('count', state.count);

	// "Try" buttons: each writes one small change into the template, a letter at a time, the way a
	// person would type it.
	const tries = {
		shout: text => text.includes('{{ name }}') ? text.replace('{{ name }}', '{{ name.toUpperCase() }}') : null,
		after: text => text + '\n\n<p v-if="count > 2">Nice, {{ name }}!</p>',
		repeat: text => text + '\n\n<p v-for="n in count">Click number {{ n }}</p>',
	};
	const buttons = [...document.querySelectorAll('[data-try]')];
	function write(target, after) {
		let from = 0;
		while (from < code.value.length && code.value[from] === target[from]) {
			from++;
		}
		const rest = code.value.slice(from);
		const added = target.slice(from, target.length - rest.length);
		let i = calm ? added.length : 0;
		buttons.forEach(button => button.disabled = true);
		(function type() {
			code.value = target.slice(0, from + i) + rest;
			render();
			if (i++ < added.length) {
				setTimeout(type, 28);
			}
			else {
				buttons.forEach(button => button.disabled = false);
				after();
			}
		})();
	}
	for (const button of buttons) {
		button.addEventListener('click', () => {
			// On a template that was changed too much to find the place, start from the original.
			const target = tries[button.dataset.try](code.value) ?? tries[button.dataset.try](initial);
			write(target, () => {
				button.classList.add('done');
				celebrate(button);
			});
		});
	}
	document.getElementById('reset').addEventListener('click', event => {
		event.preventDefault();
		code.value = initial;
		state.count = 0;
		buttons.forEach(button => button.classList.remove('done'));
		render();
	});

	// The headline and the box under it use the same value as the example.
	who.addEventListener('input', () => {
		state.name = who.value;
		if (!greeted) {
			greeted = true;
			celebrate(greet);
		}
	});
	Vue.watch(() => state.name, name => {
		greet.textContent = name || 'you';
		if (document.activeElement !== who) {
			who.value = name;
		}
		greet.classList.add('hot');
		setTimeout(() => greet.classList.remove('hot'), 350);
		show('name', name);
		flow('name');
	});
	Vue.watch(() => state.count, count => {
		show('count', count);
		flow('count');
	});
}

function playgroundUnavailable() {
	document.getElementById('playground').hidden = true;
	document.getElementById('offline').hidden = false;
	who.hidden = true;
}

// The page is read to its end only once the Vue build after this file has run or failed to load.
addEventListener('DOMContentLoaded', () => {
	if (typeof Vue === 'undefined') {
		playgroundUnavailable();
	}
	else {
		startPlayground();
	}
});
