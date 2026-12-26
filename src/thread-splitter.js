/**
 * Hierarchical social thread splitter for X (Twitter) and Threads
 * (zero dependencies, browser + Node ESM).
 */

import { countWeightedChars, getPlatformProfile } from './platforms.js';

const URL_IN_TOKEN_REGEX = /https?:\/\/[^\s<>)\]]+/g;

/**
 * Slices a string by Unicode codepoints so each slice stays within `budget`
 * weighted characters (never splitting UTF-16 surrogate pairs).
 *
 * @param {string} str
 * @param {string} target
 * @param {number} budget
 * @returns {string[]}
 */
function sliceByWeightedBudget(str, target, budget) {
  const pieces = [];
  let current = '';
  for (const ch of Array.from(str)) {
    const candidate = current + ch;
    if (current && countWeightedChars(candidate, target) > budget) {
      pieces.push(current);
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current) {
    pieces.push(current);
  }
  return pieces;
}

/**
 * Splits a single whitespace-free oversized token while keeping `https?://...` URLs
 * intact whenever avoidable.
 *
 * @param {string} token
 * @param {string} target
 * @param {number} budget
 * @returns {string[]}
 */
function splitOversizedToken(token, target, budget) {
  if (countWeightedChars(token, target) <= budget) {
    return [token];
  }

  const segments = [];
  let lastIndex = 0;
  for (const match of token.matchAll(URL_IN_TOKEN_REGEX)) {
    if (match.index > lastIndex) {
      segments.push({ text: token.slice(lastIndex, match.index), isUrl: false });
    }
    segments.push({ text: match[0], isUrl: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < token.length) {
    segments.push({ text: token.slice(lastIndex), isUrl: false });
  }

  if (segments.length === 1) {
    return sliceByWeightedBudget(token, target, budget);
  }

  const chunks = [];
  let current = '';
  for (const seg of segments) {
    if (countWeightedChars(seg.text, target) <= budget) {
      const candidate = current + seg.text;
      if (!current) {
        current = seg.text;
      } else if (countWeightedChars(candidate, target) <= budget) {
        current = candidate;
      } else {
        chunks.push(current);
        current = seg.text;
      }
    } else {
      const subPieces = sliceByWeightedBudget(seg.text, target, budget);
      for (const piece of subPieces) {
        const candidate = current + piece;
        if (!current) {
          current = piece;
        } else if (countWeightedChars(candidate, target) <= budget) {
          current = candidate;
        } else {
          chunks.push(current);
          current = piece;
        }
      }
    }
  }
  if (current) {
    chunks.push(current);
  }
  return chunks;
}

/**
 * Packs units with `separator`, delegating any single unit exceeding `budget` to `fallbackSplit`.
 *
 * @param {string[]} units
 * @param {string} separator
 * @param {string} target
 * @param {number} budget
 * @param {(unit: string, target: string, budget: number) => string[]} fallbackSplit
 * @returns {string[]}
 */
function packUnits(units, separator, target, budget, fallbackSplit) {
  const chunks = [];
  let current = '';

  for (const rawUnit of units) {
    const unit = rawUnit.trim();
    if (!unit) continue;

    if (current) {
      const candidate = `${current}${separator}${unit}`;
      if (countWeightedChars(candidate, target) <= budget) {
        current = candidate;
        continue;
      }
      chunks.push(current);
      current = '';
    }

    if (countWeightedChars(unit, target) <= budget) {
      current = unit;
    } else {
      const subChunks = fallbackSplit(unit, target, budget);
      for (let i = 0; i < subChunks.length - 1; i++) {
        chunks.push(subChunks[i]);
      }
      current = subChunks[subChunks.length - 1] || '';
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

function splitSentenceByWords(sentence, target, budget) {
  const words = sentence.split(/\s+/).filter(Boolean);
  return packUnits(words, ' ', target, budget, splitOversizedToken);
}

function splitLineBySentences(line, target, budget) {
  const sentences = line.split(/(?<=[.!?])\s+/).filter(Boolean);
  return packUnits(sentences, ' ', target, budget, splitSentenceByWords);
}

function splitParagraphByLines(paragraph, target, budget) {
  const lines = paragraph.split(/\n/).filter((l) => l.trim() !== '');
  return packUnits(lines, '\n', target, budget, splitLineBySentences);
}

function splitTextWithBudget(trimmed, target, budget) {
  const paragraphs = trimmed.split(/\n{2,}/).filter((p) => p.trim() !== '');
  return packUnits(paragraphs, '\n\n', target, budget, splitParagraphByLines);
}

/**
 * Splits a formatted social post into numbered thread posts respecting platform
 * weighted character limits and clean paragraph → line → sentence → word boundaries.
 *
 * @param {string} text
 * @param {{ target?: string, maxChars?: number, addCounter?: boolean }} [options]
 * @returns {string[]}
 */
export function splitIntoThread(text, { target = 'x', maxChars, addCounter = true } = {}) {
  if (text === null || text === undefined) return [];
  const trimmed = String(text).replace(/\r\n?/g, '\n').trim();
  if (!trimmed) return [];

  const limit = maxChars || getPlatformProfile(target).charLimit || 280;

  if (countWeightedChars(trimmed, target) <= limit) {
    return [trimmed];
  }

  if (!addCounter) {
    return splitTextWithBudget(trimmed, target, Math.max(1, limit));
  }

  // Iteratively size the counter suffix reserve (`\n\n1/N` .. `\n\nN/N`) and verify every post fits.
  let digits = 1;
  let chunks = [];

  for (let attempt = 0; attempt < 5; attempt++) {
    // Max suffix for `digits`-digit total is `\n\n` (2) + digits + `/` (1) + digits = 3 + 2 * digits
    const reserve = 3 + 2 * digits;
    const budget = Math.max(1, limit - reserve);
    chunks = splitTextWithBudget(trimmed, target, budget);

    if (chunks.length <= 1) {
      return chunks;
    }

    const actualDigits = String(chunks.length).length;
    const allFit =
      actualDigits <= digits &&
      chunks.every(
        (chunk, idx) => countWeightedChars(`${chunk}\n\n${idx + 1}/${chunks.length}`, target) <= limit
      );

    if (allFit || limit <= reserve) {
      break;
    }
    digits = Math.max(digits + 1, actualDigits);
  }

  if (chunks.length <= 1) {
    return chunks;
  }

  return chunks.map((chunk, idx) => `${chunk}\n\n${idx + 1}/${chunks.length}`);
}
