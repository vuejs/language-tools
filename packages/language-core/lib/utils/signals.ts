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

/** Keeps the last set if the new one has the same values in the same order, which the generated code follows. */
export function computedSet<T>(source: () => Set<T>): () => Set<T> {
	return computed<Set<T>>(
		oldValue => {
			const newValue = source();
			if (oldValue?.size === newValue.size) {
				const oldValues = oldValue.values();
				if ([...newValue].every(value => value === oldValues.next().value)) {
					return oldValue;
				}
			}
			return newValue;
		},
	);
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
