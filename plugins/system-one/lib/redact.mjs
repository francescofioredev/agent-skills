const RULES = [
  [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, () => '[REDACTED PRIVATE KEY]'],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, (_m, kind) => `${kind} [REDACTED]`],
  [/\b((?:Proxy-)?Authorization["']?\s*:\s*["']?(?:(?:Bearer|Basic|Token)\s+)?)([^\s"',;]+)/gi, (m, pre, v) => (v.startsWith('[REDACTED') ? m : `${pre}[REDACTED]`)],
  [/\b(?:sk-[A-Za-z0-9_-]{16,}|gh[po]_[A-Za-z0-9]{20,}|xox[a-z]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/g, () => '[REDACTED]'],
  [
    /\b([A-Za-z0-9_.-]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD)[A-Za-z0-9_.-]*)(["']?\s*[:=](?![=>])\s*)(["']?)([^\s"',;]+)/gi,
    (m, name, sep, quote, value) => (value.startsWith('[REDACTED') ? m : `${name}${sep}${quote}[REDACTED]`),
  ],
];

export function redact(text) {
  if (typeof text !== 'string') return { text, hits: 0 };
  let hits = 0;
  let out = text;
  for (const [re, fn] of RULES) {
    out = out.replace(re, (...args) => {
      const r = fn(...args);
      if (r !== args[0]) hits += 1;
      return r;
    });
  }
  return { text: out, hits };
}

export function redactDeep(value) {
  let hits = 0;
  const walk = (v) => {
    if (typeof v === 'string') {
      const r = redact(v);
      hits += r.hits;
      return r.text;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  return { value: walk(value), hits };
}

const SECRET_SOURCES = [
  /(^|[\s/"'=:<>(])\.env(\.[\w.-]+)?(?![\w-])/,
  /(~|\$HOME|\$\{HOME\})?\/\.config\//,
  /\bsecurity\s+find-/,
  /[\w-]\.(pem|key)(?![\w-])/,
  /(\bid_(rsa|ed25519|ecdsa)|\.netrc|\.npmrc|\.pgpass)\b/,
];

export function secretSource(toolInput) {
  let s;
  try {
    s = typeof toolInput === 'string' ? toolInput : JSON.stringify(toolInput ?? '');
  } catch {
    return true;
  }
  return SECRET_SOURCES.some((re) => re.test(s));
}
