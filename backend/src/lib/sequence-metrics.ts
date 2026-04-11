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
