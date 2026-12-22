/** Reads a form field as a string, ignoring missing or file fields. */
export function formString(form: FormData, key: string): string {
	const value = form.get(key);
	return typeof value === 'string' ? value : '';
}

/** Reads a boolean form field from common checkbox/switch encodings. */
export function checked(form: FormData, key: string): boolean {
	const value = form.get(key);
	return value === '1' || value === 'true' || value === 'on';
}
