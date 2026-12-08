export const AUTHORIZATION_LABEL = "agent:delegate";
export const STAGE_LABEL_PREFIX = "stage:";

export function stageKeyFromLabel(label: string): string | null {
  if (!label.startsWith(STAGE_LABEL_PREFIX)) return null;
  const key = label.slice(STAGE_LABEL_PREFIX.length).trim();
  return key.length > 0 ? key : null;
}

export function labelsIncludeAuthorization(labels: string[]): boolean {
  return labels.includes(AUTHORIZATION_LABEL);
}

export function currentStageKeyFromLabels(labels: string[]): string | null {
  const stageLabels = labels
    .map(stageKeyFromLabel)
    .filter((value): value is string => value !== null);
  if (stageLabels.length === 0) return null;
  return stageLabels[stageLabels.length - 1];
}
