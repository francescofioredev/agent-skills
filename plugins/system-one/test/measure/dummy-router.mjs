// Baseline router for the scorer: pick roster entries whose name appears in the prompt. No provider calls.
export function suggest({ prompt, roster }) {
  const p = prompt.toLowerCase();
  const picks = roster.map((e) => e.name).filter((n) => {
    const word = n.split(':').pop().toLowerCase();
    return word.length >= 4 && p.includes(word);
  });
  return { picks: picks.slice(0, 3), unsettled: false };
}
