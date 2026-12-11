const TONE_MAP: Record<string, { base: string; tone: number }> = {
  ā: { base: 'a', tone: 1 }, á: { base: 'a', tone: 2 }, ǎ: { base: 'a', tone: 3 }, à: { base: 'a', tone: 4 },
  ē: { base: 'e', tone: 1 }, é: { base: 'e', tone: 2 }, ě: { base: 'e', tone: 3 }, è: { base: 'e', tone: 4 },
  ī: { base: 'i', tone: 1 }, í: { base: 'i', tone: 2 }, ǐ: { base: 'i', tone: 3 }, ì: { base: 'i', tone: 4 },
  ō: { base: 'o', tone: 1 }, ó: { base: 'o', tone: 2 }, ǒ: { base: 'o', tone: 3 }, ò: { base: 'o', tone: 4 },
  ū: { base: 'u', tone: 1 }, ú: { base: 'u', tone: 2 },ǔ: { base: 'u', tone: 3 }, ù: { base: 'u', tone: 4 },
  ǖ: { base: 'v', tone: 1 }, ǘ: { base: 'v', tone: 2 }, ǚ: { base: 'v', tone: 3 }, ǜ: { base: 'v', tone: 4 },
  ü: { base: 'v', tone: 5 },
};

export interface NormalizedPinyin {
  original: string;
  plain: string;
  compact: string;
  numbered: string;
  tones: string;
}

/**
 * Normalizes Pinyin with diacritics (e.g. "nǐ hǎo", "ǚ") or numbered pinyin ("ni3 hao3")
 * into plain searchable text ("ni hao"), compact ("nihao"), numbered ("ni3 hao3"), and tone pattern ("3-3").
 */
export function normalizePinyin(input: string): NormalizedPinyin {
  const cleaned = input.trim().toLowerCase().replace(/[.,!?，。！？、]/g, ' ');
  if (!cleaned) {
    return { original: input, plain: '', compact: '', numbered: '', tones: '' };
  }

  const rawSyllables = cleaned.split(/\s+/).filter(Boolean);
  const plainParts: string[] = [];
  const numberedParts: string[] = [];
  const toneList: number[] = [];

  for (const syl of rawSyllables) {
    let detectedTone = 5;
    let outChars = '';

    // Check if syllable already ends in a tone digit 1..5
    const digitMatch = syl.match(/^([a-züv:]+)([1-5])$/);
    if (digitMatch) {
      outChars = digitMatch[1].replace(/ü|u:/g, 'v');
      detectedTone = Number(digitMatch[2]);
    } else {
      for (const ch of syl) {
        const mapped = TONE_MAP[ch];
        if (mapped) {
          outChars += mapped.base;
          if (mapped.tone >= 1 && mapped.tone <= 4) {
            detectedTone = mapped.tone;
          }
        } else if (ch >= 'a' && ch <= 'z') {
          outChars += ch;
        }
      }
    }

    if (outChars) {
      plainParts.push(outChars);
      numberedParts.push(`${outChars}${detectedTone}`);
      toneList.push(detectedTone);
    }
  }

  return {
    original: input.trim(),
    plain: plainParts.join(' '),
    compact: plainParts.join(''),
    numbered: numberedParts.join(' '),
    tones: toneList.join('-'),
  };
}

/**
 * Normalizes Vietnamese text for accent-tolerant or exact substring search.
 */
export function normalizeSearchQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function stripVietnameseAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}
