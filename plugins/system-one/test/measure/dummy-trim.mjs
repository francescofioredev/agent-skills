// Baseline trimmer for the scorer: head and tail of long outputs. No provider calls.
export function trim({ output }) {
  const lines = output.split('\n');
  if (lines.length <= 100) return { text: null };
  return { text: [...lines.slice(0, 40), `[... ${lines.length - 80} lines trimmed ...]`, ...lines.slice(-40)].join('\n') };
}
