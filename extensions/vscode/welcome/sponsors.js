// The sponsors rising from the button.
// Every sponsor becomes a bubble that leaves the sponsor button and rises to the top of the page.
async function startBubbles() {
	const layer = document.getElementById('bubbles');
	const button = document.getElementById('sponsor');
	const goo = document.getElementById('goo');
	const pill = document.getElementById('pill');
	function placePill() {
		const inside = goo.getBoundingClientRect();
		const at = button.getBoundingClientRect();
		pill.style.width = at.width + 'px';
		pill.style.height = at.height + 'px';
		// Placed with left and top, not a transform, so that it swells around its own centre.
		pill.style.left = at.left - inside.left + 'px';
		pill.style.top = at.top - inside.top + 'px';
	}
	placePill();
	addEventListener('resize', placePill);
	const wall = document.getElementById('sponsors-container');
	let svg;
	try {
		svg = await (await fetch('https://cdn.jsdelivr.net/gh/johnsoncodehk/sponsors/sponsors.svg')).text();
	}
	catch {
		return;
	}
	const sponsors = [];
	for (const link of new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('a')) {
		const image = link.querySelector('image');
		if (image) {
			sponsors.push({
				name: link.id,
				url: link.getAttribute('href'),
				src: image.getAttribute('href'),
				size: Number(image.getAttribute('width')) || 50,
			});
		}
	}
	if (calm || !sponsors.length) {
		// No motion wanted: show them standing still instead.
		wall.innerHTML = svg;
		wall.hidden = false;
		return;
	}
	// The image draws a sponsor larger the more they give; that size is all it says about the amount.
	// Against the usual size: several times larger is the top tier, clearly larger the middle one.
	const sizes = sponsors.map(sponsor => sponsor.size).sort((a, b) => a - b);
	const usual = sizes[sizes.length >> 1];
	const largest = sizes[sizes.length - 1];
	document.getElementById('sponsors-title').textContent = 'Every bubble on this page is a sponsor';
	document.getElementById('sponsors-text').textContent += ' They have been rising past you the whole way down.';
	const pool = [];
	for (const sponsor of sponsors) {
		sponsor.tier = sponsor.size > usual * 2.5 ? 'top' : sponsor.size > usual * 1.2 ? 'mid' : 'base';
		// Larger sponsors are also released more often.
		for (let i = Math.round(sponsor.size / sizes[0]); i > 0; i--) {
			pool.push(sponsor);
		}
	}
	// Everyone sees the same bubbles at the same moment, whenever they open or reload the page: nothing
	// here is left to chance. Bubble number n leaves the button at n * every milliseconds of UTC time, and
	// who it is and how it travels are computed from n alone.
	const every = 1100;
	const chance = seed => () => {
		seed = seed + 0x6D2B79F5 | 0;
		let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
	const shuffle = chance(2026);
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(shuffle() * (i + 1));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	// The largest sponsors are spread evenly through the order, each kept to one side and all at one
	// speed, so that two of them are never on top of each other.
	const names = [...new Set(pool.filter(sponsor => sponsor.tier === 'top').map(sponsor => sponsor.name))].sort();
	const turns = names.map(name => pool.filter(sponsor => sponsor.name === name));
	const tops = [];
	for (let i = 0; turns.some(turn => turn[i]); i++) {
		tops.push(...turns.map(turn => turn[i]).filter(Boolean));
	}
	const rest = pool.filter(sponsor => sponsor.tier !== 'top');
	const gap = Math.floor(pool.length / (tops.length || 1));
	for (let i = 0; i < pool.length; i++) {
		pool[i] = tops.length && (i % gap === 0 || !rest.length) ? tops.shift() : rest.shift();
	}
	function release(n) {
		const random = chance(n);
		const age = Date.now() - n * every;
		const sponsor = pool[n % pool.length];
		const size = 30 + Math.sqrt(sponsor.size / largest) * 80;
		const from = button.getBoundingClientRect();
		const side = names.indexOf(sponsor.name) % 2;
		const lane = sponsor.tier === 'top';
		const across = lane ? 0.15 + 0.7 * side : random();
		// Beside the text, not behind it: when the window is wider than the column of content, a bubble goes
		// up one of the two margins and stays large and clear. In a narrow window there are no margins, so
		// it goes anywhere and turns faint instead.
		const width = document.documentElement.clientWidth;
		const margin = document.querySelector('main').getBoundingClientRect().left;
		const beside = margin >= 70;
		const inMargin = Math.max(0, margin - size) * random() + Math.min(0, margin - size) / 2;
		const place = lane ? Math.max(0, margin - size) / 2 : inMargin;
		const x1 = !beside ? across * (width - size) : across < 0.5 ? place : width - size - place;
		// It comes out of the button's upper edge, at the point that faces where it is going: bubbles bound
		// for the left leave from the left end, so the branches do not cross.
		const r = size / 2;
		const x0 = from.left + scrollX + from.width * (0.1 + 0.8 * across) - r;
		const top = from.top + scrollY;
		// Like the branches of a tree: a bubble leaves the button sideways toward its own place, reaches it
		// within a few hundred pixels of height, and from there goes straight up, swaying a little.
		const sway = 8 + random() * 22;
		const waves = 5 + random() * 9;
		const phase = random() * 6.3;
		const reach = 140 + random() * 160;
		// How it forms, in seconds and in heights of its centre above the button's edge. It starts small
		// enough to lie inside the button, and is pushed up through the edge while it grows, so what shows
		// is a dome that rises, never a dot that grows. It hangs on by a neck until `snap`.
		const snap = 0.86;
		const small = Math.min(0.8, 0.75 * from.height / (2.2 * r));
		const sunk = -(1.1 * r * small + 3);
		const lift = 1.75 * r;
		// How far sideways it goes for each pixel it comes out: none in the middle of the button, about 35° at its ends.
		const lean = (across - 0.5) * 1.4;
		// From there to where it is above the top of the page.
		const height = top - lift + r;
		// Once free it leaves with a small kick, about twice as fast as it will drift, and soon slows to that.
		const speed = lane ? 20 : 26 + random() * 26;
		const launch = 90;
		const flight = risen => risen / speed - 0.55 * launch / speed * (1 - Math.exp(-risen / launch));
		const duration = (snap + flight(height)) * 1000;
		if (age >= duration) {
			// It left so long ago that it is already gone.
			return;
		}
		// The button's own color at the point it comes out of, so the two are one body of liquid.
		const tint = 'color-mix(in srgb, var(--green), var(--blue) '
			+ 45 * Math.min(1, Math.max(0, (x0 + r - scrollX - from.left) / from.width)) + '%)';
		// A real link: it opens the sponsor's site without any help from the extension.
		const bubble = document.createElement('a');
		bubble.href = sponsor.url;
		bubble.target = '_blank';
		bubble.rel = 'noopener';
		// Not in the tab order: they come and go. The button and the still picture are the way in by keyboard.
		bubble.tabIndex = -1;
		bubble.className = 'bubble ' + sponsor.tier;
		bubble.title = sponsor.name;
		bubble.style.width = bubble.style.height = size + 'px';
		bubble.style.setProperty('--liquid', tint);
		const face = document.createElement('img');
		face.src = sponsor.src;
		face.alt = '';
		bubble.append(face);
		// The same liquid as the button, lying over the face: the bubble leaves as a drop of it, and the
		// liquid then draws back from the middle to the edge and lets the face through.
		const skin = document.createElement('s');
		bubble.append(skin);
		let label;
		if (sponsor.tier === 'top') {
			label = document.createElement('b');
			label.textContent = sponsor.name;
			bubble.append(label);
		}
		layer.append(bubble);
		// The liquid it comes out of: a drop that travels with it, and the neck that holds it to the button.
		const coat = size * 1.3;
		const inside = goo.getBoundingClientRect();
		const frames = [];
		const drops = [];
		const necks = [];
		const skins = [];
		const labels = [];
		// A frame every few hundredths of a second while it forms, comes free and wobbles; after that more
		// frames near the button, where the path bends, than far from it.
		const step = snap / 31;
		const settled = Math.min(snap + 0.9, duration / 1000);
		const moments = [];
		for (let i = 0; i * step < settled; i++) {
			const after = i * step - snap;
			let risen = 0;
			for (let low = 0, high = height, n = 0; after > 0 && n < 24; n++) {
				risen = (low + high) / 2;
				[low, high] = flight(risen) < after ? [risen, high] : [low, risen];
			}
			moments.push([i * step, risen]);
		}
		for (let i = 1; i <= 60; i++) {
			const risen = height * Math.pow(i / 60, 2);
			if (snap + flight(risen) > settled || i === 60) {
				moments.push([snap + flight(risen), risen]);
			}
		}
		const ease = v => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v);
		for (const [second, risen] of moments) {
			const offset = Math.min(1, second * 1000 / duration);
			const t = risen / height;
			// Freed, it first goes on straight up and only then bends toward its place, never steeper
			// sideways than it rises.
			const far = Math.max(reach, Math.abs(x1 - x0) * 0.9);
			const branch = 1 - Math.exp(-Math.pow(risen / far, 1.5));
			// While it hangs on: `held` runs from 0 to 1. It starts slowly against the surface, balloons, and
			// slows again as the neck holds it back.
			const held = Math.min(1, second / snap);
			const free = Math.max(0, second - snap);
			const centre = sunk + (lift - sunk) * (0.65 * ease(held) + 0.35 * held * held);
			const y = top - centre - r - risen;
			// It does not come straight up: it leans the way it is going, more the nearer the end of the button
			// it comes out of, so together they spread like a fan. Freed, it keeps that lean for a moment.
			const from0 = x0 + lean * (Math.max(0, centre) + 60 * (1 - Math.exp(-risen / 60)));
			const x = from0 + (x1 - from0) * branch + Math.sin(t * waves + phase) * sway * branch;
			const formed = small + (1 - small) * (1 - Math.pow(1 - Math.min(1, held / 0.85), 2));
			// Its shape: a wide dome while it pushes through, pulled long by the neck, and when the neck
			// breaks it swings between wide and tall a few times before it is round.
			const stretch = held < 0.5
				? -0.1 * (1 - held / 0.5)
				: held < 1
				? 0.13 * Math.pow(held * 2 - 1, 2)
				: 0.13 * Math.exp(-free / 0.3) * Math.cos(free / 0.34 * 2 * Math.PI);
			const wide = 1 - stretch * 0.75;
			const tall = 1 + stretch;
			// The bubble's own size at this height.
			const grown = formed * (1 - (beside ? 0.25 : 0.6) * t);
			// How far the liquid has drawn back from the face: not at all while it hangs on, completely within
			// a second of coming free.
			const open = ease((free - 0.12) / 0.75);
			// The face and the light on it show only as far as it is out of the button.
			const out = Math.min(1, Math.max(0, centre / (r * formed) + 0.6));
			frames.push({
				offset,
				transform: 'translate(' + x + 'px,' + y + 'px) scale(' + grown * wide + ',' + grown * tall + ')',
				opacity: out * (beside ? 1 - 0.35 * t : Math.max(0.22, 1 - risen / 420)),
			});
			// The drop in the liquid layer is the bubble's own size, a little more: one body with it. Once
			// free it draws in behind the face.
			const rim = 1.1 - 0.3 * ease((free - 0.08) / 0.5);
			const dropX = x - inside.left - scrollX;
			const dropY = y - inside.top - scrollY;
			drops.push({
				offset,
				transform: 'translate(' + (dropX + (size - coat) / 2) + 'px,' + (dropY + (size - coat) / 2) + 'px) scale('
					+ grown * wide * size / coat * rim + ',' + grown * tall * size / coat * rim + ')',
			});
			// The neck: liquid drawn from the point it came out of to its centre. It thins as it is pulled
			// long and then gives way at once.
			const rootX = x0 + r - inside.left - scrollX;
			const rootY = top + 8 - inside.top - scrollY;
			const dx = dropX + r - rootX;
			const dy = dropY + r - rootY;
			const thick = held < 1
				? (10 + 0.35 * r) * ease((held - 0.45) / 0.2) - (0.35 * r - 1) * Math.pow(Math.max(0, held - 0.65) / 0.35, 1.5)
				: 11 * (1 - ease(free / 0.06));
			necks.push({
				offset,
				transform: 'translate(' + rootX + 'px,' + rootY + 'px) rotate(' + Math.atan2(dx, -dy) + 'rad) scale('
					+ thick / 20 + ',' + (dy < 0 ? Math.hypot(dx, dy) / 20 : 0) + ')',
			});
			skins.push({ offset, '--open': open * 80 + '%' });
			labels.push({ offset, opacity: open });
		}
		// It starts as far along as its age says, so a page opened late shows it where everyone else sees it.
		const rise = bubble.animate(frames, { duration, easing: 'linear' });
		rise.currentTime = age;
		// Everything that travels with it keeps its pace, also when it is held under the pointer.
		const along = [skin.animate(skins, { duration, easing: 'linear' })];
		if (label) {
			along.push(label.animate(labels, { duration, easing: 'linear' }));
		}
		along.forEach(part => part.currentTime = age);
		const attached = (snap + 0.7) * 1000;
		// The drop of liquid it leaves in, and its neck. They keep the bubble's pace, also when the bubble is
		// held under the pointer, and are gone once the two have parted.
		let liquid = [];
		if (age < attached) {
			const drop = document.createElement('i');
			drop.style.width = drop.style.height = coat + 'px';
			const neck = document.createElement('u');
			drop.style.setProperty('--liquid', tint);
			neck.style.setProperty('--liquid', tint);
			goo.append(neck, drop);
			const flow = drop.animate(drops, { duration, easing: 'linear' });
			liquid = [flow, neck.animate(necks, { duration, easing: 'linear' })];
			liquid.forEach(part => part.currentTime = age);
			const parted = setInterval(() => {
				if (flow.currentTime >= attached || !bubble.isConnected) {
					clearInterval(parted);
					drop.remove();
					neck.remove();
					liquid = [];
				}
			}, 100);
		}
		if (age < 1300) {
			// The button swells while it pushes one out, and springs back when it lets go.
			placePill();
			const letGo = snap / 1.3;
			pill.animate([
				{ scale: '1', easing: 'ease-in-out' },
				{ scale: '1.02 1.07', offset: letGo, easing: 'ease-out' },
				{ scale: '0.995 0.975', offset: letGo + 0.09, easing: 'ease-in-out' },
				{ scale: '1.003 1.015', offset: letGo + 0.2, easing: 'ease-in-out' },
				{ scale: '1' },
			], 1300).currentTime = age;
		}
		rise.onfinish = () => bubble.remove();
		// Under the pointer a bubble slows down and stays; it moves on when the pointer leaves.
		let wanted = 1;
		let gliding = false;
		const glide = () => {
			const rate = rise.playbackRate + (wanted - rise.playbackRate) * 0.12;
			rise.playbackRate = Math.abs(wanted - rate) < 0.01 ? wanted : rate;
			for (const part of [...liquid, ...along]) {
				part.playbackRate = rise.playbackRate;
			}
			gliding = rise.playbackRate !== wanted && bubble.isConnected;
			if (gliding) {
				requestAnimationFrame(glide);
			}
		};
		const set = rate => {
			wanted = rate;
			if (!gliding) {
				gliding = true;
				requestAnimationFrame(glide);
			}
		};
		bubble.addEventListener('pointerenter', () => set(0));
		bubble.addEventListener('pointerleave', () => set(1));
	}
	// Start with every bubble that can still be on its way (the slowest one sets how far back to look),
	// then let each next one go when its time comes.
	let next;
	const restart = () => {
		layer.replaceChildren();
		for (const drop of goo.querySelectorAll(':not(#pill)')) {
			drop.remove();
		}
		const farthest = button.getBoundingClientRect().top + scrollY + 200;
		next = Math.floor(Date.now() / every) - Math.ceil((farthest / 16 + 2) * 1000 / every);
		catchUp();
	};
	// A bubble is removed when its animation ends, and that is only noticed while the page is being drawn.
	// So bubbles are let go only while it is: `drawn` is when the last frame was. When frames come back
	// after a pause, everything starts over from what the time says, instead of making up for each
	// bubble that was missed.
	let drawn = performance.now();
	const catchUp = () => {
		if (!document.hidden && performance.now() - drawn < 1500) {
			for (const now = Math.floor(Date.now() / every); next <= now; next++) {
				release(next);
			}
		}
	};
	const frame = () => {
		const paused = performance.now() - drawn;
		drawn = performance.now();
		if (paused > 3000) {
			restart();
		}
		requestAnimationFrame(frame);
	};
	restart();
	requestAnimationFrame(frame);
	setInterval(catchUp, 100);
	// A change of view or of the window's size moves everything the paths were computed from.
	let settle;
	addEventListener('relayout', restart);
	addEventListener('resize', () => {
		clearTimeout(settle);
		settle = setTimeout(restart, 250);
	});
}
startBubbles();
