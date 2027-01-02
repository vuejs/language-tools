interface BaseEvents {
	/** Fired by every field. */
	(e: 'blur'): void;
}

export interface SignatureEvents extends BaseEvents {
	/**
	 * Fired on a change.
	 * @deprecated use `input`
	 */
	(e: 'change' | 'update', value: string): void;
	/** Fired on input. */
	(e: 'input', value: string): void;
	/** Fired on input of a number. */
	(e: 'input', value: number): void;
	(e: 'undocumented'): void;
}

export interface PropertyEvents {
	/** Fired on save. */
	save: [id: number];
	/** Fired on close. */
	close: [];
}
