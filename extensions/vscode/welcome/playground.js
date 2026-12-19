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

// Where a value goes, drawn as thin lines over the page: from the state to each place in the template that uses it, and
// from there to what it changed on the screen. `before` is what the result showed before the change.
function flow(name, before) {
	const result = document.querySelector('.pane.result');
	const tokens = [...paint.querySelectorAll('[data-v="' + name + '"]')];
	for (const token of tokens) {
		token.classList.add('hot');
		setTimeout(() => token.classList.remove('hot'), 600);
	}
	result.classList.add('hot');
	setTimeout(() => result.classList.remove('hot'), 600);
	if (calm) {
		return;
	}
	Vue.nextTick(() => {
		const badge = document.getElementById('now-' + name).getBoundingClientRect();
		if (!seen(badge)) {
			return;
		}
		const targets = changed(before).filter(target => seen(target)).slice(0, 4);
		const segments = [];
		tokens.filter(token => seen(token.getBoundingClientRect())).slice(0, 3).forEach((token, i) => {
			const box = token.getBoundingClientRect();
			segments.push({
				key: 'state' + i,
				from: [badge.left + badge.width / 2, badge.bottom],
				to: [box.left + box.width / 2, box.top],
				stage: 0,
			});
			targets.forEach((target, j) =>
				segments.push({
					key: 'screen' + i + '-' + j,
					from: [box.right, box.top + box.height / 2],
					to: [target.left + target.width / 2, target.bottom + 2],
					stage: 1,
					below: true,
				})
			);
		});
		trace(segments);
	});
}
const seen = box => box.height > 0 && box.top >= 0 && box.bottom <= innerHeight;
// What the result shows: each piece of text in it, and the value of each field. An element whose text is all one
// piece gets a new piece when it changes, so that piece is also kept under the element.
function showing() {
	const shown = new Map();
	const walk = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
	while (walk.nextNode()) {
		const node = walk.currentNode;
		shown.set(node, node.data);
		if (node.parentNode.childNodes.length === 1) {
			shown.set(node.parentNode, node.data);
		}
	}
	for (const field of document.querySelectorAll('#app input')) {
		shown.set(field, field.value);
	}
	return shown;
}
// Where the result shows something else than `before`: the part of each text that changed, and each field that is not
// being typed in.
function changed(before) {
	const boxes = [];
	for (const [node, now] of showing()) {
		const was = before.get(node)
			?? (node.parentNode?.childNodes.length === 1 ? before.get(node.parentNode) : undefined);
		if (
			was === now || node === document.activeElement || node instanceof Element && !(node instanceof HTMLInputElement)
		) {
			continue;
		}
		if (node instanceof HTMLInputElement) {
			const box = node.getBoundingClientRect();
			boxes.push(new DOMRect(box.left + 10, box.top + 6, 24, box.height - 12));
			continue;
		}
		let from = 0;
		let to = 0;
		if (was !== undefined) {
			while (from < now.length && now[from] === was[from]) {
				from++;
			}
			while (to < now.length - from && now[now.length - 1 - to] === was[was.length - 1 - to]) {
				to++;
			}
		}
		boxes.push(textBox(node, from, now.length - to));
	}
	return boxes;
}
function textBox(node, from, to) {
	const range = document.createRange();
	range.setStart(node, Math.min(from, node.length));
	range.setEnd(node, Math.max(from, to));
	return range.getBoundingClientRect();
}
// The lines on the screen, while they show: one picture over the page, gone when they have faded. A change that comes
// while they still show moves their ends instead of drawing more lines. A segment is drawn after the stage before it.
let traced;
function trace(segments, marks = []) {
	if (!segments.length && !marks.length) {
		return;
	}
	const make = (name, attributes) => {
		const element = document.createElementNS('http://www.w3.org/2000/svg', name);
		for (const [key, value] of Object.entries(attributes)) {
			element.setAttribute(key, value);
		}
		return element;
	};
	if (!traced) {
		const svg = make('svg', { class: 'trace', 'aria-hidden': 'true' });
		const defs = make('defs', {});
		svg.append(defs);
		document.body.append(svg);
		traced = { svg, defs, lines: new Map(), marks: [], count: 0 };
	}
	const { svg, defs, lines } = traced;
	const keep = new Set();
	for (const { key, from: [x1, y1], to: [x2, y2], stage, below } of segments) {
		keep.add(key);
		// A gentle S between the two ends, along the way they are farther apart. One that points at something on the
		// screen comes up to it from below, so it never runs through the text before it.
		const across = Math.abs(x2 - x1) > Math.abs(y2 - y1);
		const d = 'M' + x1 + ' ' + y1 + 'C' + (across ? (x1 + x2) / 2 + ' ' + y1 : x1 + ' ' + (y1 + y2) / 2) + ' '
			+ (below ? x2 + ' ' + (y2 + 40) : across ? (x1 + x2) / 2 + ' ' + y2 : x2 + ' ' + (y1 + y2) / 2) + ' ' + x2 + ' '
			+ y2;
		const ends = { x1, y1, x2, y2 };
		let line = lines.get(key);
		if (line) {
			line.path.setAttribute('d', d);
			Object.entries(ends).forEach(([name, value]) => line.fade.setAttribute(name, value));
			continue;
		}
		// It fades out toward where it starts, so it reads as going one way.
		const id = 'trace-' + traced.count++;
		const fade = make('linearGradient', { id, gradientUnits: 'userSpaceOnUse', ...ends });
		fade.append(make('stop', { offset: 0, 'stop-opacity': 0 }), make('stop', { offset: 0.6 }));
		const path = make('path', { d, pathLength: 1, stroke: 'url(#' + id + ')' });
		defs.append(fade);
		svg.append(path);
		path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
			duration: 300,
			delay: stage * 260,
			easing: 'cubic-bezier(0.3, 0, 0.2, 1)',
			fill: 'both',
		});
		lines.set(key, { path, fade });
	}
	for (const [key, { path, fade }] of lines) {
		if (!keep.has(key)) {
			path.remove();
			fade.remove();
			lines.delete(key);
		}
	}
	traced.marks.forEach(mark => mark.remove());
	traced.marks = marks.map(box => {
		const mark = make('rect', { x: box.left - 4, y: box.top - 1, width: box.width + 8, height: box.height + 2, rx: 4 });
		svg.prepend(mark);
		mark.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
		return mark;
	});
	traced.fading?.cancel();
	const fading = traced.fading = svg.animate([{ opacity: 1 }, { opacity: 0 }], {
		duration: 300,
		delay: 900,
		fill: 'forwards',
	});
	fading.onfinish = () => {
		svg.remove();
		traced = undefined;
	};
}
// The lines of the code from one place in it to another, one box each.
function codeLines(start, end) {
	const range = document.createRange();
	const walk = document.createTreeWalker(paint, NodeFilter.SHOW_TEXT);
	let at = 0;
	while (walk.nextNode()) {
		const node = walk.currentNode;
		if (at <= start && start <= at + node.length) {
			range.setStart(node, start - at);
		}
		if (at <= end && end <= at + node.length) {
			range.setEnd(node, end - at);
			break;
		}
		at += node.length;
	}
	const boxes = [];
	for (const box of range.getClientRects()) {
		const line = boxes.find(other => Math.abs(other.top - box.top) < 4);
		if (!line) {
			boxes.push(DOMRect.fromRect(box));
		}
		else if (box.width) {
			const right = Math.max(line.right, box.right);
			line.x = Math.min(line.x, box.x);
			line.width = right - line.x;
		}
	}
	return boxes.filter(box => box.width && seen(box));
}
// What the result shows now that it did not show in `before`: a template that changed builds the result anew, so the
// texts are compared, not the places.
function newTexts(before) {
	const was = [...before.values()];
	const boxes = [];
	const walk = document.createTreeWalker(document.getElementById('app'), NodeFilter.SHOW_TEXT);
	while (walk.nextNode()) {
		const node = walk.currentNode;
		const i = was.indexOf(node.data);
		if (i >= 0) {
			was.splice(i, 1);
		}
		else if (node.data.trim()) {
			boxes.push(textBox(node, 0, node.length));
		}
	}
	return boxes.filter(seen).slice(0, 4);
}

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
		const before = [...showing()].filter(([node]) => node.nodeType === Node.TEXT_NODE);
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
				if (!calm) {
					// The lines just written light up, and a line goes from them to whatever they made new.
					const lines = codeLines(from, from + added.length);
					const last = lines[lines.length - 1];
					trace(
						last
							? newTexts(new Map(before)).map((box, j) => ({
								key: 'made' + j,
								from: [last.right + 4, last.top + last.height / 2],
								to: [box.left + box.width / 2, box.bottom + 2],
								stage: 0,
								below: true,
							}))
							: [],
						lines,
					);
				}
			}
		})();
	}
	for (const button of buttons) {
		button.addEventListener('click', () => {
			// On a template that was changed too much to find the place, start from the original.
			const target = tries[button.dataset.try](code.value) ?? tries[button.dataset.try](initial);
			write(target, () => button.classList.add('done'));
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
	});
	Vue.watch(() => state.name, name => {
		const before = showing();
		greet.textContent = name || 'you';
		if (document.activeElement !== who) {
			who.value = name;
		}
		greet.classList.add('hot');
		setTimeout(() => greet.classList.remove('hot'), 350);
		show('name', name);
		flow('name', before);
	});
	Vue.watch(() => state.count, count => {
		const before = showing();
		show('count', count);
		flow('count', before);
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
