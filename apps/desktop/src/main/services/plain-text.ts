/** One line of untrusted text for the screen, without control or format characters such as bidi overrides. Undefined when nothing is left. */
export const plainText = (text: string | undefined, maxLength: number): string | undefined =>
  text?.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, maxLength) || undefined
