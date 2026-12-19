// What the whole welcome page needs: messages to the extension, the two views, the small demos.
const vscode = acquireVsCodeApi();
// Changes the view in place: nothing is loaded again. Without a view, or with the one already shown, it
// goes back to the top.
function show(view) {
	if (!view || document.body.dataset.view === view) {
		scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
		return;
	}
	const swap = () => {
		document.body.dataset.view = view;
		scrollTo(0, 0);
		// The page has another height now, so the bubbles are put where they belong on it.
		dispatchEvent(new Event('relayout'));
	};
	if (document.startViewTransition && !calm) {
		document.startViewTransition(swap);
	}
	else {
		swap();
	}
}
function send(command, value) {
	vscode.postMessage({ command, value });
}
// What a link or a button does is written on it: `data-show` is the view it changes to (without one, the top of
// the page), `data-send` the command it sends to the extension. One listener serves them all, already while the
// rest of the page is loading.
addEventListener('click', event => {
	const target = event.target.closest('[data-show], [data-send]');
	if (!target) {
		return;
	}
	event.preventDefault();
	if (target.dataset.send) {
		send(target.dataset.send);
	}
	else {
		show(target.dataset.show);
	}
});
// What the extension found in the workspace comes after the page is shown: it shows the variants of that state, and
// puts each text in as text.
addEventListener('message', event => {
	const found = event.data;
	if (found?.command !== 'workspace') {
		return;
	}
	const apply = () => {
		for (const element of document.querySelectorAll('[data-when]')) {
			element.hidden = !element.dataset.when.split(' ').includes(found.state);
		}
		for (const element of document.querySelectorAll('[data-fill]')) {
			const text = found[element.dataset.fill];
			if (typeof text === 'string') {
				element.textContent = text;
			}
		}
		for (const element of document.querySelectorAll('.status')) {
			element.classList.toggle('warn', found.state === 'install');
		}
	};
	if (document.readyState === 'loading') {
		addEventListener('DOMContentLoaded', apply, { once: true });
	}
	else {
		apply();
	}
});
addEventListener('change', event => {
	if (event.target.id === 'show-updates') {
		send('toggleShowUpdates', event.target.checked);
	}
});
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function celebrate(element) {
	if (calm) {
		return;
	}
	const box = element.getBoundingClientRect();
	for (let i = 0; i < 18; i++) {
		const bit = document.createElement('i');
		bit.className = 'bit';
		bit.style.background = ['#42d392', '#647eff', '#ffffff'][i % 3];
		document.body.append(bit);
		const angle = Math.PI * 2 * i / 18;
		const far = 40 + Math.random() * 50;
		const x = box.left + Math.min(box.width / 2, 20);
		const y = box.top + Math.min(box.height / 2, 20);
		bit.animate([
			{ transform: 'translate(' + x + 'px,' + y + 'px) scale(1)', opacity: 1 },
			{
				transform: 'translate(' + (x + Math.cos(angle) * far) + 'px,' + (y + Math.sin(angle) * far + 30)
					+ 'px) scale(0)',
				opacity: 0,
			},
		], { duration: 700 + Math.random() * 300, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)' }).onfinish = () => bit.remove();
	}
}
addEventListener('DOMContentLoaded', () => {
	// A small screen plays like the real thing: the text is typed, then the editor answers.
	const play = demo => {
		const typed = demo.querySelector('[data-type]');
		const run = demo.run = (demo.run || 0) + 1;
		demo.classList.remove('play');
		void demo.offsetWidth;
		if (!typed || calm) {
			demo.classList.add('play');
			return;
		}
		const text = typed.dataset.type ||= typed.textContent;
		demo.classList.add('typing');
		let i = 0;
		(function type() {
			if (demo.run !== run) {
				return;
			}
			typed.textContent = text.slice(0, i);
			if (i++ < text.length) {
				setTimeout(type, 140);
			}
			else {
				demo.classList.remove('typing');
				demo.classList.add('play');
			}
		})();
	};
	const seen = new IntersectionObserver(entries => {
		for (const entry of entries) {
			if (entry.isIntersecting) {
				seen.unobserve(entry.target);
				setTimeout(play, [...entry.target.parentNode.children].indexOf(entry.target) * 450, entry.target);
			}
		}
	}, { threshold: 0.6 });
	for (const demo of document.querySelectorAll('.demo')) {
		seen.observe(demo);
		demo.addEventListener('pointerenter', () => play(demo));
	}
});
