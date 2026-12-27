const numberPattern = /[+\-−]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?[%％]?/g;
const clausePattern = /[^，。；：！？;!?\r\n]+/g;

function numericText(text, offset = 0) {
  return {
    pattern: text.replace(numberPattern, "\0").trim(),
    numbers: [...text.matchAll(numberPattern)].map((match) => {
      const token = match[0];
      const start = offset + match.index;
      return {
        start,
        end: start + token.length,
        value: Number(token.replace(/[,%％]/g, "").replace("−", "-")),
        percent: /[%％]$/.test(token),
      };
    }),
  };
}

function uniqueNumericClauses(text) {
  const clauses = new Map();
  for (const match of text.matchAll(clausePattern)) {
    const clause = numericText(match[0], match.index);
    if (!clause.numbers.length) continue;
    // 重复句式无法仅凭措辞匹配到同一项。
    clauses.set(clause.pattern, clauses.has(clause.pattern) ? null : clause);
  }
  return clauses;
}

export function changingNumberRanges(text, variants) {
  const alternatives = new Set(variants.filter((value) => value != null).map(String));
  alternatives.delete(text);
  if (!alternatives.size) return [];
  const current = numericText(text);
  if (!current.numbers.length) return [];

  const changed = new Map();
  function compare(left, right) {
    for (const [i, token] of left.numbers.entries()) {
      const other = right.numbers[i];
      if (other && (other.value !== token.value || other.percent !== token.percent)) {
        changed.set(token.start, token);
      }
    }
  }

  let currentClauses;
  for (const alternative of alternatives) {
    const other = numericText(alternative);
    if (other.pattern === current.pattern) {
      compare(current, other);
      continue;
    }
    // 个别档位追加说明时，仍可比较措辞一致的独立分句。
    currentClauses ??= uniqueNumericClauses(text);
    const otherClauses = uniqueNumericClauses(alternative);
    for (const [pattern, clause] of currentClauses) {
      const counterpart = otherClauses.get(pattern);
      if (clause && counterpart) compare(clause, counterpart);
    }
  }
  return [...changed.values()].sort((a, b) => a.start - b.start);
}

export function renderNumberRanges(text, ranges, escape, start = 0, end = text.length) {
  let output = "";
  let offset = start;
  for (const range of ranges) {
    if (range.start < start || range.end > end) continue;
    output += escape(text.slice(offset, range.start));
    output += '<span class="scaled-value">' + escape(text.slice(range.start, range.end)) + "</span>";
    offset = range.end;
  }
  return output + escape(text.slice(offset, end));
}

export function changingValuesHTML(value, variants, escape) {
  const text = String(value ?? "");
  return renderNumberRanges(text, changingNumberRanges(text, variants), escape);
}
