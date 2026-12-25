/**
 * Unicode Mathematical Alphanumeric Symbol and box-drawing mappings
 * for converting Markdown into Skool-compatible Unicode text.
 */

export const HORIZONTAL_RULE = '\u2500'.repeat(30);
export const FACEBOOK_HORIZONTAL_RULE = '\u2501'.repeat(18);

const ASCII_UPPER_A = 0x41;
const ASCII_UPPER_Z = 0x5a;
const ASCII_LOWER_A = 0x61;
const ASCII_LOWER_Z = 0x7a;
const ASCII_DIGIT_0 = 0x30;
const ASCII_DIGIT_9 = 0x39;

/**
 * Maps ASCII letters and optionally digits to target Unicode blocks while
 * leaving all other characters (emojis, punctuation, non-ASCII, whitespace) untouched.
 *
 * @param {string} text
 * @param {object} config
 * @param {number} config.upperStart - Starting code point for A-Z.
 * @param {number} config.lowerStart - Starting code point for a-z.
 * @param {number|null} [config.digitStart=null] - Starting code point for 0-9, or null to keep ASCII digits.
 * @param {Record<string, string>|null} [config.exceptions=null] - Exact character overrides.
 * @returns {string}
 */
function mapAlphanumeric(text, { upperStart, lowerStart, digitStart = null, exceptions = null }) {
  if (!text) return '';
  let result = '';
  for (const ch of text) {
    if (exceptions && Object.hasOwn(exceptions, ch)) {
      result += exceptions[ch];
      continue;
    }
    const cp = ch.codePointAt(0);
    if (cp >= ASCII_UPPER_A && cp <= ASCII_UPPER_Z) {
      result += String.fromCodePoint(upperStart + (cp - ASCII_UPPER_A));
    } else if (cp >= ASCII_LOWER_A && cp <= ASCII_LOWER_Z) {
      result += String.fromCodePoint(lowerStart + (cp - ASCII_LOWER_A));
    } else if (digitStart !== null && cp >= ASCII_DIGIT_0 && cp <= ASCII_DIGIT_9) {
      result += String.fromCodePoint(digitStart + (cp - ASCII_DIGIT_0));
    } else {
      result += ch;
    }
  }
  return result;
}

/**
 * Converts text to Mathematical Sans-Serif Bold UPPERCASE (H1 style).
 * Lowercase ASCII a-z are uppercased first; digits map to Sans-Serif Bold digits.
 */
export function toSansBoldUpper(text) {
  return mapAlphanumeric(text, {
    upperStart: 0x1d5d4,
    lowerStart: 0x1d5d4,
    digitStart: 0x1d7ec,
  });
}

/**
 * Converts text to Mathematical Sans-Serif Bold preserving case (H4 style).
 */
export function toSansBold(text) {
  return mapAlphanumeric(text, {
    upperStart: 0x1d5d4,
    lowerStart: 0x1d5ee,
    digitStart: 0x1d7ec,
  });
}

/**
 * Converts text to Mathematical Bold Serif preserving case (H2 / **bold** style).
 */
export function toSerifBold(text) {
  return mapAlphanumeric(text, {
    upperStart: 0x1d400,
    lowerStart: 0x1d41a,
    digitStart: 0x1d7ce,
  });
}

/**
 * Converts text to Mathematical Sans-Serif Italic preserving case (H3 style; digits remain plain ASCII).
 */
export function toSansItalic(text) {
  return mapAlphanumeric(text, {
    upperStart: 0x1d608,
    lowerStart: 0x1d622,
    digitStart: null,
  });
}

/**
 * Converts text to Mathematical Italic Serif preserving case (*italic* style; digits remain plain ASCII).
 * Maps lowercase 'h' to U+210E (Planck constant) due to the Unicode gap at U+1D455.
 */
export function toSerifItalic(text) {
  return mapAlphanumeric(text, {
    upperStart: 0x1d434,
    lowerStart: 0x1d44e,
    digitStart: null,
    exceptions: { h: '\u210e' },
  });
}

/**
 * Converts text to Mathematical Bold Italic Serif preserving case (***bold italic*** style; digits remain plain ASCII).
 */
export function toSerifBoldItalic(text) {
  return mapAlphanumeric(text, {
    upperStart: 0x1d468,
    lowerStart: 0x1d482,
    digitStart: null,
  });
}

/**
 * Converts text to Mathematical Sans-Serif Bold Italic preserving case (Facebook bold-italic style; digits remain plain ASCII).
 */
export function toSansBoldItalic(text) {
  return mapAlphanumeric(text, {
    upperStart: 0x1d63c,
    lowerStart: 0x1d656,
    digitStart: null,
  });
}

/**
 * Converts text to Mathematical Monospace (`inline code` / fenced code style).
 */
export function toMonospace(text) {
  return mapAlphanumeric(text, {
    upperStart: 0x1d670,
    lowerStart: 0x1d68a,
    digitStart: 0x1d7f6,
  });
}

/**
 * Applies combining long stroke overlay (U+0336) after each codepoint, leaving newlines untouched.
 */
export function toStrikethrough(text) {
  if (!text) return '';
  let result = '';
  for (const ch of Array.from(text)) {
    result += ch === '\n' || ch === '\r' ? ch : `${ch}\u0336`;
  }
  return result;
}

/**
 * Applies combining low line (U+0332) after each codepoint, leaving newlines untouched.
 */
export function toUnderline(text) {
  if (!text) return '';
  let result = '';
  for (const ch of Array.from(text)) {
    result += ch === '\n' || ch === '\r' ? ch : `${ch}\u0332`;
  }
  return result;
}
