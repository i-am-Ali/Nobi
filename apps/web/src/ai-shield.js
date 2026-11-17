/**
 * Nobi AI Shield - On-Device Client-Side Intelligence & Threat Analysis
 * 100% Zero-Knowledge: Operates exclusively within the local browser runtime.
 */

// Historical tactical lexicon inspired by the 1973 Nubian signalmen
export const NUBIAN_TACTICAL_LEXICON = {
  'tank': 'kidin',
  'tanks': 'kidini',
  'aircraft': 'ounji',
  'airplane': 'ounji',
  'crossing': 'todji',
  'cross': 'tod',
  'water': 'aman',
  'canal': 'aman-dour',
  'artillery': 'maro',
  'fire': 'maro',
  'infantry': 'koli',
  'soldiers': 'koligi',
  'base': 'nook',
  'retreat': 'doli',
  'advance': 'aadi',
  'ready': 'seero',
  'strike': 'kor'
};

/**
 * Scan message content for suspicious links, phishing vectors, and malicious patterns.
 */
export function analyzeThreatLevel(text) {
  const result = {
    level: 'SAFE', // SAFE, WARNING, DANGER
    flags: [],
    extractedUrls: []
  };

  if (!text || typeof text !== 'string') return result;

  // Extract URLs
  const urlRegex = /(https?:\/\/[^\s]+)/gi;
  const matches = text.match(urlRegex) || [];
  result.extractedUrls = matches;

  for (const urlStr of matches) {
    try {
      const parsed = new URL(urlStr);

      // Check 1: Direct IP address usage in URL (common phishing indicator)
      if (/^(\d{1,3}\.){3}\d{1,3}$/.test(parsed.hostname)) {
        result.level = 'DANGER';
        result.flags.push(`Suspicious direct IP address host: ${parsed.hostname}`);
      }

      // Check 2: Suspicious credential keywords in URL query or path
      const suspiciousKeywords = ['login', 'signin', 'verify', 'wallet', 'seed', 'password', 'bank', 'auth'];
      const matchedKeyword = suspiciousKeywords.find(kw => parsed.pathname.toLowerCase().includes(kw) || parsed.search.toLowerCase().includes(kw));
      if (matchedKeyword) {
        if (result.level !== 'DANGER') result.level = 'WARNING';
        result.flags.push(`Potentially sensitive credential action detected: '${matchedKeyword}' in ${parsed.hostname}`);
      }

      // Check 3: Unusual high-risk top-level domains
      const riskyTLDs = ['.xyz', '.top', '.work', '.click', '.gq', '.cf', '.tk'];
      if (riskyTLDs.some(tld => parsed.hostname.endsWith(tld))) {
        if (result.level !== 'DANGER') result.level = 'WARNING';
        result.flags.push(`Uncommon or high-risk domain extension detected: ${parsed.hostname}`);
      }
    } catch {
      result.flags.push(`Malformed URL detected: ${urlStr}`);
    }
  }

  // Check 4: Social engineering urgency cues
  const urgencyKeywords = ['urgent action required', 'account suspended immediately', 'send money now', 'unauthorized transaction detected'];
  for (const phrase of urgencyKeywords) {
    if (text.toLowerCase().includes(phrase)) {
      if (result.level === 'SAFE') result.level = 'WARNING';
      result.flags.push(`Urgency cue detected: "${phrase}"`);
    }
  }

  return result;
}

/**
 * Encodes message using the Nubian Tactical Lexicon
 */
export function applyNubianTacticalObfuscation(text) {
  let transformed = text;
  for (const [englishWord, nubianTerm] of Object.entries(NUBIAN_TACTICAL_LEXICON)) {
    const regex = new RegExp(`\\b${englishWord}\\b`, 'gi');
    transformed = transformed.replace(regex, `[${nubianTerm}]`);
  }
  return transformed;
}

/**
 * Decodes tagged Nubian terms back to original English hints
 */
export function decodeNubianTacticalHints(text) {
  let transformed = text;
  const reverseMap = {};
  for (const [eng, nub] of Object.entries(NUBIAN_TACTICAL_LEXICON)) {
    reverseMap[nub.toLowerCase()] = eng;
  }

  for (const [nubianTerm, englishWord] of Object.entries(reverseMap)) {
    const regex = new RegExp(`\\[${nubianTerm}\\]`, 'gi');
    transformed = transformed.replace(regex, `${englishWord} (${nubianTerm})`);
  }
  return transformed;
}
