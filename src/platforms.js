/**
 * Declarative multi-platform social profiles, weighted character counters,
 * hashtag counters, and post diagnostics (zero dependencies, browser + Node ESM).
 */

export const PLATFORM_ORDER = Object.freeze([
  'skool',
  'facebook',
  'linkedin',
  'x',
  'tiktok',
  'instagram',
  'threads',
]);

export const PLATFORM_PROFILES = Object.freeze({
  skool: Object.freeze({
    id: 'skool',
    label: 'Skool',
    defaultFontStyle: 'serif',
    divider: '\u2500'.repeat(30),
    charLimit: null,
    altCharLimit: null,
    foldChars: null,
    foldLines: null,
    hashtagLimit: null,
    protectHashtags: false,
    protectCashtags: false,
    supportsThreads: false,
    supportsLinkInBio: false,
    defaultLinkStyle: 'parens',
  }),
  facebook: Object.freeze({
    id: 'facebook',
    label: 'Facebook',
    defaultFontStyle: 'sans',
    divider: '\u2501'.repeat(18),
    charLimit: 63206,
    altCharLimit: null,
    foldChars: 140,
    foldLines: 4,
    hashtagLimit: null,
    protectHashtags: true,
    protectCashtags: false,
    supportsThreads: false,
    supportsLinkInBio: false,
    defaultLinkStyle: 'dash',
  }),
  linkedin: Object.freeze({
    id: 'linkedin',
    label: 'LinkedIn',
    defaultFontStyle: 'sans',
    divider: '\u2501'.repeat(18),
    charLimit: 3000,
    altCharLimit: null,
    foldChars: 210,
    foldLines: 3,
    hashtagLimit: null,
    protectHashtags: true,
    protectCashtags: false,
    supportsThreads: false,
    supportsLinkInBio: false,
    defaultLinkStyle: 'dash',
  }),
  x: Object.freeze({
    id: 'x',
    label: 'X',
    defaultFontStyle: 'sans',
    divider: '\u2501'.repeat(12),
    charLimit: 280,
    altCharLimit: 25000,
    foldChars: null,
    foldLines: null,
    hashtagLimit: null,
    protectHashtags: true,
    protectCashtags: true,
    supportsThreads: true,
    supportsLinkInBio: false,
    defaultLinkStyle: 'dash',
  }),
  tiktok: Object.freeze({
    id: 'tiktok',
    label: 'TikTok',
    defaultFontStyle: 'sans',
    divider: '\u2501'.repeat(14),
    charLimit: 2200,
    altCharLimit: 4000,
    foldChars: 100,
    foldLines: 2,
    hashtagLimit: null,
    protectHashtags: true,
    protectCashtags: false,
    supportsThreads: false,
    supportsLinkInBio: true,
    defaultLinkStyle: 'dash',
  }),
  instagram: Object.freeze({
    id: 'instagram',
    label: 'Instagram',
    defaultFontStyle: 'sans',
    divider: '\u2501'.repeat(16),
    charLimit: 2200,
    altCharLimit: null,
    foldChars: 125,
    foldLines: 3,
    hashtagLimit: 30,
    protectHashtags: true,
    protectCashtags: false,
    supportsThreads: false,
    supportsLinkInBio: true,
    defaultLinkStyle: 'dash',
  }),
  threads: Object.freeze({
    id: 'threads',
    label: 'Threads',
    defaultFontStyle: 'sans',
    divider: '\u2501'.repeat(14),
    charLimit: 500,
    altCharLimit: null,
    foldChars: null,
    foldLines: null,
    hashtagLimit: null,
    protectHashtags: true,
    protectCashtags: false,
    supportsThreads: true,
    supportsLinkInBio: false,
    defaultLinkStyle: 'dash',
  }),
});

const URL_REGEX = /https?:\/\/[^\s<>)\]]+/g;
const HASHTAG_REGEX = /(^|(?<=[\s(]))#[A-Za-z][A-Za-z0-9_]{0,63}/g;
const X_TCO_URL_WEIGHT = 23;

/**
 * Returns the platform profile for a target ID, falling back to `skool`.
 *
 * @param {string} [target]
 * @returns {(typeof PLATFORM_PROFILES)[keyof typeof PLATFORM_PROFILES]}
 */
export function getPlatformProfile(target) {
  return (target && Object.hasOwn(PLATFORM_PROFILES, target) && PLATFORM_PROFILES[target]) || PLATFORM_PROFILES.skool;
}

/**
 * Returns the `twitter-text` v3 character weight (1 or 2) for a single Unicode codepoint.
 *
 * @param {number} cp
 * @returns {1 | 2}
 */
function getXCodepointWeight(cp) {
  if (
    (cp >= 0x0000 && cp <= 0x10ff) ||
    (cp >= 0x2000 && cp <= 0x200d) ||
    (cp >= 0x2010 && cp <= 0x201f) ||
    (cp >= 0x2032 && cp <= 0x2037)
  ) {
    return 1;
  }
  return 2;
}

function sumXSegmentWeight(segment) {
  let total = 0;
  for (const ch of segment) {
    total += getXCodepointWeight(ch.codePointAt(0));
  }
  return total;
}

/**
 * Counts characters for a given target platform.
 * On `x`, applies `t.co` 23-character URL weighting and `twitter-text` v3 Unicode codepoint weights.
 * On all other platforms, counts Unicode codepoints (`Array.from`).
 *
 * @param {string} text
 * @param {string} [target='skool']
 * @returns {number}
 */
export function countWeightedChars(text, target = 'skool') {
  if (text === null || text === undefined || text === '') return 0;
  const str = String(text);
  if (!str) return 0;

  if (target !== 'x') {
    return Array.from(str).length;
  }

  let weight = 0;
  let lastIndex = 0;
  for (const match of str.matchAll(URL_REGEX)) {
    if (match.index > lastIndex) {
      weight += sumXSegmentWeight(str.slice(lastIndex, match.index));
    }
    weight += X_TCO_URL_WEIGHT;
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < str.length) {
    weight += sumXSegmentWeight(str.slice(lastIndex));
  }
  return weight;
}

/**
 * Counts valid social `#hashtags` outside of `http(s)://` URLs.
 *
 * @param {string} text
 * @returns {number}
 */
export function countHashtags(text) {
  if (text === null || text === undefined || text === '') return 0;
  const withoutUrls = String(text).replace(URL_REGEX, ' ');
  const matches = withoutUrls.match(HASHTAG_REGEX);
  return matches ? matches.length : 0;
}

function computeFoldInfo(profile, chars, lines) {
  if (!profile.foldChars && !profile.foldLines) {
    return null;
  }

  if (profile.id === 'facebook') {
    if (lines > 4 || chars > 240) {
      return { folds: true, label: 'Folds behind "See more" (~line 4)' };
    }
    if (chars > 140) {
      return { folds: true, label: 'May fold on narrow mobile (~140+ chars)' };
    }
    return { folds: false, label: 'Fits above "See more"' };
  }

  const foldsByChars = profile.foldChars !== null && chars > profile.foldChars;
  const foldsByLines = profile.foldLines !== null && lines > profile.foldLines;
  if (foldsByChars) {
    return { folds: true, label: `Folds behind "see more" (~${profile.foldChars} chars)` };
  }
  if (foldsByLines) {
    return { folds: true, label: `Folds behind "see more" (~${profile.foldLines} lines)` };
  }
  return { folds: false, label: 'Fits above "see more"' };
}

/**
 * Computes live character, limit, "see more" fold, and hashtag diagnostics for a target platform.
 *
 * @param {string} text
 * @param {{ target?: string, useAltLimit?: boolean }} [options]
 */
export function getPlatformDiagnostics(text, { target = 'skool', useAltLimit = false } = {}) {
  const profile = getPlatformProfile(target);
  const str = text === null || text === undefined ? '' : String(text);
  const chars = str ? Array.from(str).length : 0;
  const weightedChars = countWeightedChars(str, profile.id);
  const lines = str ? str.split(/\r?\n/).length : 0;

  const charLimit = useAltLimit && profile.altCharLimit ? profile.altCharLimit : profile.charLimit;
  const effectiveCount = profile.id === 'x' ? weightedChars : chars;
  const overLimit = charLimit !== null ? effectiveCount > charLimit : false;
  const remaining = charLimit !== null ? charLimit - effectiveCount : null;
  const foldInfo = computeFoldInfo(profile, chars, lines);
  const hashtagCount = countHashtags(str);
  const overHashtagLimit = profile.hashtagLimit !== null ? hashtagCount > profile.hashtagLimit : false;

  return {
    target: profile.id,
    chars,
    weightedChars,
    lines,
    charLimit,
    overLimit,
    remaining,
    foldInfo,
    hashtagCount,
    hashtagLimit: profile.hashtagLimit,
    overHashtagLimit,
  };
}
