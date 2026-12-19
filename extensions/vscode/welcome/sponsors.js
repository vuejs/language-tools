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
		svg = await (await fetch(wall.dataset.file)).text();
	}
	catch {
		return;
	}
	// The file is a picture of the sponsors. What the page takes from it is, for each sponsor, a name, a link, a
	// face, a size and a place; nothing else of it goes into the page. A link is kept only if it is a web address.
	const picture = new DOMParser().parseFromString(svg, 'image/svg+xml');
	const sponsors = [];
	for (const link of picture.querySelectorAll('a')) {
		const image = link.querySelector('image');
		const url = webAddress(link.getAttribute('href'));
		if (image && url) {
			sponsors.push({
				name: link.id,
				url,
				src: image.getAttribute('href'),
				size: Number(image.getAttribute('width')) || 50,
				x: Number(image.getAttribute('x')) || 0,
				y: Number(image.getAttribute('y')) || 0,
			});
		}
	}
	if (!sponsors.length) {
		return;
	}
	if (calm) {
		// No motion wanted: show them standing still instead, where the picture puts them.
		wall.append(stillWall(sponsors, picture.documentElement.getAttribute('viewBox')));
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
		// The amount shows in a bubble's size and style only: every sponsor is released equally often.
		pool.push(sponsor);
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
	function release(n, onItsWay) {
		const random = chance(n);
		const age = onItsWay ? Date.now() - n * every : 0;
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
		// It comes out of the button's outline, at the point that faces where it is going: bubbles bound for
		// the left leave from the left end, so the branches do not cross. The outline is the straight upper
		// edge and most of each round end; `turn` is the way the outline faces at that point, away from
		// upright. About half of them leave from the two ends, where the outline already faces outward.
		const r = size / 2;
		const round = from.height / 2;
		const flat = from.width - 2 * round;
		const ends = 1.2;
		const walked = (1 - Math.cos(Math.PI * across)) / 2 * (flat + 2 * round * ends) - round * ends;
		const turn = (walked - Math.min(flat, Math.max(0, walked))) / round;
		const outX = from.left + scrollX + round + walked - turn * round + round * Math.sin(turn);
		const outY = from.top + scrollY + round * (1 - Math.cos(turn));
		// Like the branches of a tree: a bubble leaves the button sideways toward its own place, reaches it
		// within a few hundred pixels of height, and from there goes straight up, swaying a little.
		const sway = 8 + random() * 22;
		const waves = 5 + random() * 9;
		const phase = random() * 6.3;
		const reach = 140 + random() * 160;
		// How it forms, in seconds and in distances of its centre from the button's outline. It starts small
		// enough to lie inside the button, and is pushed out through the outline while it grows, so what
		// shows is a dome that rises, never a dot that grows. It hangs on by a neck until `snap`.
		const snap = 1.1;
		const small = Math.min(0.8, 0.75 * from.height / (2.2 * r));
		const sunk = -(1.1 * r * small + 3) * Math.cos(turn);
		const lift = 1.5 * r + 14;
		// A larger one swings more slowly when it comes free.
		const swing = 0.3 * Math.sqrt(r / 32);
		// Its whole way is one line, given by how far `up` it is above the point it comes out of. It comes
		// out the way the outline faces there and keeps that line until it is half out. From there it turns
		// into its branch, gently: a branch is never much flatter than the way it came out, so one that left
		// upward spreads less than one that left from an end. `branch` is how much of the way across it has
		// gone, and `lead` how much of that the way it came out gives it for each pixel up.
		const aim = x1 + r - outX;
		const bend = Math.max(reach, Math.abs(aim) / (Math.abs(Math.tan(turn)) + 0.9));
		const lead = Math.max(0, Math.tan(turn) / aim);
		const branch = up => {
			const past = Math.max(0, up - lift / 2);
			return 1 - Math.exp(-lead * Math.max(0, up) - past * past / (past + lift) / bend);
		};
		const aside = up => up < 0 ? Math.tan(turn) * up : aim * branch(up);
		// Where the button's outline is from a point: the way straight out of it there, and how far outside
		// it the point is.
		const outline = (x, y) => {
			const axis = x - from.left - scrollX - round;
			const dx = axis - Math.min(flat, Math.max(0, axis));
			const dy = y - from.top - scrollY - round;
			const far = Math.hypot(dx, dy);
			return far ? [dx / far, dy / far, far - round] : [0, -1, -round];
		};
		// It is free when its centre is `lift` away from the button, which at an end of the button is sooner
		// than above it. `top` is how far up that is.
		let top = lift;
		for (let low = 0, high = lift, n = 0; n < 12; n++) {
			top = (low + high) / 2;
			[low, high] = outline(outX + aside(top), outY - top)[2] < lift ? [top, high] : [low, top];
		}
		// From there to where it is above the top of the page.
		const height = outY - top + r;
		// Once free it leaves with a small kick, about twice as fast as it will drift, and soon slows to that.
		const speed = lane ? 20 : 26 + random() * 26;
		const launch = 90;
		const flight = risen => risen / speed - 0.55 * launch / speed * (1 - Math.exp(-risen / launch));
		// How much of its way out it is still moving at the end of, so that it comes free a little faster
		// than the neck let it go, never slower.
		const carry = Math.min(0.5, Math.max(0.1, speed / 0.45 * snap / (top - sunk) / 2.3));
		const duration = (snap + flight(height)) * 1000;
		if (age >= duration) {
			// It left so long ago that it is already gone.
			return;
		}
		// The button's own color at the point it comes out of, so the two are one body of liquid. The button
		// is painted with a gradient at 100 degrees; this is how far along it that point lies.
		const slant = [Math.sin(100 * Math.PI / 180), -Math.cos(100 * Math.PI / 180)];
		const shade = 0.5 + ((outX - scrollX - from.left - from.width / 2) * slant[0]
					+ (outY - scrollY - from.top - round) * slant[1]) / (from.width * slant[0] + from.height * slant[1]);
		const tint = 'color-mix(in srgb, var(--green), var(--blue) ' + 45 * Math.min(1, Math.max(0, shade)) + '%)';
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
		// The neck is two strips, one from the button and one from the drop, that meet until it breaks.
		const coat = size * 1.3;
		const inside = goo.getBoundingClientRect();
		const frames = [];
		const drops = [];
		const stumps = [];
		const tails = [];
		const skins = [];
		const labels = [];
		// A frame every few hundredths of a second while it forms, comes free and wobbles, twice as many
		// around the moment the neck breaks; after that more frames near the button, where the path bends,
		// than far from it.
		const step = snap / 31;
		const settled = Math.min(snap + 0.9, duration / 1000);
		const moments = [];
		for (let second = 0; second < settled; second += second > snap - 0.1 && second < snap + 0.36 ? step / 2 : step) {
			let risen = 0;
			for (let low = 0, high = height, n = 0; second > snap && n < 24; n++) {
				risen = (low + high) / 2;
				[low, high] = flight(risen) < second - snap ? [risen, high] : [low, risen];
			}
			moments.push([second, risen]);
		}
		for (let i = 1; i <= 60; i++) {
			const risen = height * Math.pow(i / 60, 2);
			if (snap + flight(risen) > settled || i === 60) {
				moments.push([snap + flight(risen), risen]);
			}
		}
		const ease = v => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v);
		// The neck stands on the button under the drop and goes along the surface with it, starting a little
		// inside. Once the drop is free, what is left of the neck stays where it broke.
		const root = 8;
		let neck;
		// What is still inside the button has to fit in it. Along the upper edge there is room for all of
		// it. At a round end there is not, so there it comes out through a narrower opening and swells once
		// it is clear. `fits` asks whether a drop of this radius here stays inside the button everywhere it
		// has not yet passed the outline.
		const fits = (x, y, radius, [wayX, wayY, clear]) => {
			for (let i = 0; i < 48; i++) {
				const dx = radius * Math.cos(i * Math.PI / 24);
				const dy = radius * Math.sin(i * Math.PI / 24);
				if (dx * wayX + dy * wayY < -clear && outline(x + dx, y + dy)[2] > 12) {
					return false;
				}
			}
			return true;
		};
		// Where it is at a moment: its left and top, and the outline under its centre.
		const where = (second, risen) => {
			const held = Math.min(1, second / snap);
			const up = sunk + (top - sunk) * ((1 - carry) * ease(held) + carry * held * held) + risen;
			const x = outX - r + aside(up) + Math.sin(risen / height * waves + phase) * sway * branch(up);
			return [x, outY - r - up, outline(x + r, outY - up)];
		};
		// How much of its size it has at each moment: all of it by the time it is nearly free, as far as it
		// fits. It never shrinks on its way, and it does not swell all at once when the room comes: its
		// whole size takes half a second at least.
		const growth = moments.map(([second, risen]) => {
			const [x, y, under] = where(second, risen);
			let part = small + (1 - small) * ease(second / snap / 0.9);
			if (second < snap && !fits(x + r, y + r, 1.1 * r * part, under)) {
				for (let low = 0, high = part, n = 0; n < 10; n++) {
					part = (low + high) / 2;
					[low, high] = fits(x + r, y + r, 1.1 * r * part, under) ? [part, high] : [low, part];
				}
			}
			return part;
		});
		for (let i = growth.length - 1; i > 0; i--) {
			growth[i - 1] = Math.min(growth[i - 1], growth[i]);
		}
		for (let i = 1; i < growth.length; i++) {
			growth[i] = Math.min(growth[i], growth[i - 1] + (moments[i][0] - moments[i - 1][0]) / 0.5);
		}
		let parting = 0;
		for (const [i, [second, risen]] of moments.entries()) {
			const offset = Math.min(1, second * 1000 / duration);
			const t = risen / height;
			// While it hangs on: `held` runs from 0 to 1. It starts slowly against the surface, balloons, and
			// slows again as the neck holds it back.
			const held = Math.min(1, second / snap);
			const free = Math.max(0, second - snap);
			const [x, y, under] = where(second, risen);
			const clear = under[2];
			const formed = growth[i];
			if (!free) {
				neck = {
					spin: Math.atan2(under[0], -under[1]),
					x: x + r - under[0] * (clear + root) - inside.left - scrollX,
					y: y + r - under[1] * (clear + root) - inside.top - scrollY,
				};
			}
			const spin = neck.spin;
			// Its shape: a wide dome while it pushes through, pulled long by the neck, and when the neck
			// breaks it swings between wide and long a few times before it is round. All of that along the
			// line of the neck, which is `spin` away from upright; the face itself is never turned.
			const stretch = held < 0.5
				? -0.1 * (1 - held / 0.5)
				: held < 1
				? 0.13 * Math.pow(held * 2 - 1, 2)
				: 0.13 * Math.exp(-free / swing) * Math.cos(free / swing * 5.5);
			const wide = 1 - stretch * 0.75;
			const long = 1 + stretch;
			const shape = ' rotate(' + spin + 'rad) scale(' + wide + ',' + long + ') rotate(' + -spin + 'rad) scale(';
			// The bubble's own size at this height.
			const grown = formed * (1 - (beside ? 0.25 : 0.6) * t);
			// How far the liquid has drawn back from the face: not at all while it hangs on, completely within
			// a second of coming free.
			const open = ease((free - 0.12) / 0.75);
			// The face and the light on it show only as far as it is out of the button.
			const out = Math.min(1, Math.max(0, clear / (r * formed) + 0.2));
			frames.push({
				offset,
				transform: 'translate(' + x + 'px,' + y + 'px)' + shape + grown + ')',
				opacity: out * (beside ? 1 - 0.35 * t : Math.max(0.22, 1 - risen / 420)),
			});
			// The drop in the liquid layer is the bubble's own size, a little more: one body with it. Once
			// free it draws in behind the face.
			const rim = 1.1 - 0.3 * ease((free - 0.08) / 0.5);
			const dropX = x - inside.left - scrollX;
			const dropY = y - inside.top - scrollY;
			drops.push({
				offset,
				transform: 'translate(' + (dropX + (size - coat) / 2) + 'px,' + (dropY + (size - coat) / 2) + 'px)' + shape
					+ grown * size / coat * rim + ')',
			});
			// The neck. `body` is how far the drop's own body reaches down it, `gap` the open stretch
			// between the button and the drop. It thins as it is pulled long. It breaks nearer the drop: the
			// end left on the drop is drawn into it, the stump left on the button sinks back, wider and lower,
			// and the surface comes up once more there before it lies still.
			const body = r * grown * long * rim;
			const gap = Math.max(0, clear - body);
			parting = free ? parting : gap;
			const thick = (10 + 0.35 * r) * ease((held - 0.45) / 0.2)
				- (0.35 * r - 3) * Math.pow(Math.max(0, held - 0.65) / 0.35, 1.5);
			const drawn = Math.min(1, free / 0.11);
			const sunken = Math.min(1, free / 0.13);
			const again = Math.min(1, Math.max(0, free - 0.13) / 0.22);
			const stump = free
				? root - 2 * sunken + 0.62 * parting * Math.pow(1 - sunken, 2) + 7 * Math.sin(again * Math.PI)
				: root + 0.62 * gap;
			const tail = free ? body * (1 - 0.2 * drawn) + 0.45 * parting * Math.pow(1 - drawn, 2) : body + 0.45 * gap;
			stumps.push({
				offset,
				transform: 'translate(' + neck.x + 'px,' + neck.y + 'px) rotate(' + spin + 'rad) scale('
					+ (again < 1 ? thick + 17 * sunken : 0) / 20 + ',' + stump / 20 + ')',
			});
			tails.push({
				offset,
				transform: 'translate(' + (dropX + r) + 'px,' + (dropY + r) + 'px) rotate(' + (spin + Math.PI) + 'rad) scale('
					+ (drawn < 1 ? thick + 5 * drawn : 0) / 20 + ',' + tail / 20 + ')',
			});
			skins.push({ offset, '--open': open * 80 + '%' });
			labels.push({ offset, opacity: open });
		}
		// One that is already on its way when the page starts over is as far along as its age says, so a page opened
		// late shows it where everyone else sees it. A new one starts on the first frame that draws it, so it leaves
		// the button with its liquid also when that frame comes late, on a busy or throttled page.
		const start = animation => {
			if (onItsWay) {
				animation.currentTime = age;
			}
		};
		const rise = bubble.animate(frames, { duration, easing: 'linear' });
		start(rise);
		// Everything that travels with it keeps its pace, also when it is held under the pointer.
		const along = [untilStill(skin, skins, '--open', duration)];
		if (label) {
			along.push(untilStill(label, labels, 'opacity', duration));
		}
		along.forEach(start);
		const attached = (snap + 0.7) * 1000;
		// The drop of liquid it leaves in, and the two ends of its neck. They keep the bubble's pace, also when
		// the bubble is held under the pointer, and are gone once the two have parted.
		let liquid = [];
		if (age < attached) {
			const parts = [['i', drops], ['u', stumps], ['u', tails]].map(([tag, moves]) => {
				const part = document.createElement(tag);
				part.style.setProperty('--liquid', tint);
				goo.append(part);
				liquid.push(part.animate(moves, { duration, easing: 'linear' }));
				return part;
			});
			parts[0].style.width = parts[0].style.height = coat + 'px';
			liquid.forEach(start);
			const flow = liquid[0];
			const parted = setInterval(() => {
				if (flow.currentTime >= attached || !bubble.isConnected) {
					clearInterval(parted);
					parts.forEach(part => part.remove());
					liquid = [];
				}
			}, 100);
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
		catchUp(true);
	};
	// A bubble is removed when its animation ends, and that is only noticed while the page is being drawn.
	// So bubbles are let go only while it is: `drawn` is when the last frame was. When frames come back
	// after a pause, everything starts over from what the time says, instead of making up for each
	// bubble that was missed.
	let drawn = performance.now();
	const catchUp = (onItsWay = false) => {
		if (!document.hidden && performance.now() - drawn < 1500) {
			for (const now = Math.floor(Date.now() / every); next <= now; next++) {
				release(next, onItsWay);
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
	setInterval(() => catchUp(), 100);
	// A change of view or of the window's size moves everything the paths were computed from.
	let settle;
	addEventListener('relayout', restart);
	addEventListener('resize', () => {
		clearTimeout(settle);
		settle = setTimeout(restart, 250);
	});
}
// Animates `key` of `element` through `keys` only until its last change, then holds it there. A running animation of
// the liquid's opening is worked out again on every frame, for every bubble on the page, even when it no longer
// changes; once it is still, a finished one costs nothing.
function untilStill(element, keys, key, duration) {
	let last = keys.length - 1;
	while (last > 1 && keys[last - 1][key] === keys[last][key]) {
		last--;
	}
	const end = keys[last].offset || 1;
	return element.animate(
		keys.slice(0, last + 1).map(frame => ({ ...frame, offset: frame.offset / end })),
		{ duration: duration * end, easing: 'linear', fill: 'forwards' },
	);
}
// The address, if it is one on the web; a link to anything else (a file, a command, a script) is not kept.
function webAddress(text) {
	try {
		const url = new URL(text);
		if (url.protocol === 'https:' || url.protocol === 'http:') {
			return url.href;
		}
	}
	catch {}
}
// The sponsors as a picture that stands still: each face cut round, in its place, and a link.
function stillWall(sponsors, viewBox) {
	const make = (name, attributes) => {
		const element = document.createElementNS('http://www.w3.org/2000/svg', name);
		for (const [key, value] of Object.entries(attributes)) {
			element.setAttribute(key, value);
		}
		return element;
	};
	const wall = make('svg', viewBox ? { viewBox } : {});
	sponsors.forEach((sponsor, i) => {
		const r = sponsor.size / 2;
		const round = make('clipPath', { id: 'sponsor-face-' + i });
		round.append(make('circle', { cx: sponsor.x + r, cy: sponsor.y + r, r }));
		const link = make('a', { href: sponsor.url, target: '_blank' });
		link.append(
			round,
			make('image', {
				x: sponsor.x,
				y: sponsor.y,
				width: sponsor.size,
				height: sponsor.size,
				href: sponsor.src,
				'clip-path': 'url(#sponsor-face-' + i + ')',
			}),
		);
		wall.append(link);
	});
	return wall;
}
startBubbles();
