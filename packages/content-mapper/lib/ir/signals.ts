import { computed } from 'alien-signals';

export function reactiveArray<I, O>(
	getArr: () => I[],
	getGetter: (item: () => I, index: number) => () => O,
) {
	const arr = computed(getArr);
	const length = computed(() => arr().length);
	const keys = computed(
		() => {
			const keys: string[] = [];
			for (let i = 0; i < length(); i++) {
				keys.push(String(i));
			}
			// the target is an array, whose `length` is an own key that cannot be removed
			keys.push('length');
			return keys;
		},
	);
	const items = computed<(() => O)[]>(
		array => {
			array ??= [];
			while (array.length < length()) {
				const index = array.length;
				const item = computed(() => arr()[index]!);
				array.push(computed(getGetter(item, index)));
			}
			if (array.length > length()) {
				array.length = length();
			}
			return array;
		},
	);

	return new Proxy([], {
		get(_, p, receiver) {
			if (p === 'length') {
				return length();
			}
			const index = typeof p === 'string' ? Number(p) : -1;
			if (String(index) === p && index >= 0) {
				return items()[index]?.();
			}
			return Reflect.get(items(), p, receiver);
		},
		has(_, p) {
			return Reflect.has(items(), p);
		},
		ownKeys() {
			return keys();
		},
		getOwnPropertyDescriptor(target, p) {
			if (p === 'length') {
				return { ...Reflect.getOwnPropertyDescriptor(target, p), value: length() };
			}
			const index = typeof p === 'string' ? Number(p) : -1;
			if (String(index) === p && index >= 0 && index < length()) {
				return { value: items()[index]!(), writable: false, enumerable: true, configurable: true };
			}
		},
	}) as unknown as readonly Readonly<O>[];
}

/** A set that keeps its identity while its items stay the same, in the same order, as code is generated in its order. */
export function computedSet<T>(source: () => Set<T>): () => Set<T> {
	return computed<Set<T>>(
		oldValue => {
			const newValue = source();
			if (oldValue?.size === newValue.size && isSameOrder(oldValue, newValue)) {
				return oldValue;
			}
			return newValue;
		},
	);
}

function isSameOrder<T>(a: Set<T>, b: Set<T>) {
	const items = b.values();
	for (const item of a) {
		if (items.next().value !== item) {
			return false;
		}
	}
	return true;
}

export function computedArray<T>(
	source: () => T[],
	compareFn = (oldItem: T, newItem: T) => oldItem === newItem,
) {
	return computed<T[]>(
		oldArr => {
			oldArr ??= [];
			const newArr = source();
			if (oldArr.length === newArr.length && oldArr.every((item, index) => compareFn(item, newArr[index]!))) {
				return oldArr;
			}
			return newArr;
		},
	);
}
