// The company's mail handle (frontend#30; API repo api#50): 2 to 40 lowercase letters, digits or
// hyphens, starting and ending with a letter or digit. The API checks it and has the final say;
// these only help fill the sign-up field.
export const HANDLE_MAX_LENGTH = 40

// A suggestion made from the company name, close to Rails' parameterize, which the API uses when
// sign-up sends no handle: accents removed ("Café" → "cafe"), lowercase, each run of anything else
// becomes one hyphen, no hyphen at either end, at most 40 characters. Empty when the name has
// nothing it can use, such as only non-Latin script.
export function handleFrom(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, HANDLE_MAX_LENGTH)
    .replace(/-+$/, '')
}

// What's left of a typed handle once it's lowercased and anything other than a-z, 0-9 and
// hyphens is dropped. The start-and-end rule is left to the API, so a hyphen can be typed at
// the end on the way to the next word.
export function cleanHandle(typed: string): string {
  return typed.toLowerCase().replace(/[^a-z0-9-]/g, '')
}
