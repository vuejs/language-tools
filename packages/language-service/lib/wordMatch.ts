/**
 * Where the words of `name` start that start with `letter`, which an editor requires of the first letter that is typed.
 * A word starts at an uppercase letter, and at and after a character that is no letter or digit.
 */
export function getWordsStartingWith(name: string, letter: string) {
	const lowerCaseName = name.toLowerCase();
	const lowerCaseLetter = letter.toLowerCase();
	const starts: number[] = [];
	for (let i = lowerCaseName.indexOf(lowerCaseLetter); i !== -1; i = lowerCaseName.indexOf(lowerCaseLetter, i + 1)) {
		if (i === 0 || /[^a-z\d]/.test(name[i]!) || /[^A-Za-z\d]/.test(name[i - 1]!)) {
			starts.push(i);
		}
	}
	return starts;
}

/** Whether an editor finds the component `name` by the typed `word`, whose letters follow in the name from the start of a word. */
export function canMatchWord(name: string, word: string) {
	const letters = word.replace(/-/g, '').toLowerCase();
	return !letters || getWordsStartingWith(name, letters[0]!).some(start => {
		let i = start - 1;
		return [...letters].every(letter => (i = name.toLowerCase().indexOf(letter, i + 1)) !== -1);
	});
}
