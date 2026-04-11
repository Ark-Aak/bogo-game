export function countInversions(sequence: number[]): number {
  let count = 0;

  for (let left = 0; left < sequence.length; left += 1) {
    for (let right = left + 1; right < sequence.length; right += 1) {
      if (sequence[left] > sequence[right]) {
        count += 1;
      }
    }
  }

  return count;
}

export function inversionDelta(beforeSequence: number[], afterSequence: number[]): number {
  return countInversions(afterSequence) - countInversions(beforeSequence);
}

export function minimumSwapSteps(sequence: number[]): number {
  const visited = new Array(sequence.length).fill(false);
  let swaps = 0;

  for (let index = 0; index < sequence.length; index += 1) {
    if (visited[index] || sequence[index] === index + 1) {
      continue;
    }

    let cycleLength = 0;
    let cursor = index;

    while (!visited[cursor]) {
      visited[cursor] = true;
      cursor = sequence[cursor] - 1;
      cycleLength += 1;
    }

    if (cycleLength > 0) {
      swaps += cycleLength - 1;
    }
  }

  return swaps;
}

export function formatSignedDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}
