const POW_BASE_DIFFICULTY = 1;
const POW_DIFFICULTY_STEP_USES = 2;

export function computeDisplayedDifficulty(usageCount: number) {
  return POW_BASE_DIFFICULTY + Math.floor(usageCount / POW_DIFFICULTY_STEP_USES);
}
