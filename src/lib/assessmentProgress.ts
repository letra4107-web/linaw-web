export interface SavedAssessmentAnswer {
  event_id: string;
  content_id: string;
  assessment_item_id: string;
  content_attempt_id: string;
  transcript: string;
  durationSeconds: number | null;
}
export interface AssessmentProgress { attempt_id: string; status: string; answers: SavedAssessmentAnswer[] }
type Item = { assessment_item_id: string; content_id: string; answer_options: string[] | null };

export function restoreAssessmentProgress(items: Item[], saved: SavedAssessmentAnswer[] = []) {
  const answers: Record<string, { assessment_item_id: string; content_attempt_id: string }> = {};
  const selections: Record<string, string | null> = {};
  for (const item of items) {
    const receipt = saved.find(answer => answer.assessment_item_id === item.assessment_item_id && answer.content_id === item.content_id);
    if (!receipt?.content_attempt_id) continue;
    answers[item.assessment_item_id] = { assessment_item_id: item.assessment_item_id, content_attempt_id: receipt.content_attempt_id };
    selections[item.assessment_item_id] = item.answer_options?.includes(receipt.transcript) ? receipt.transcript : null;
  }
  const unanswered = items.findIndex(item => !answers[item.assessment_item_id]);
  return { answers, selections, questionIndex: unanswered < 0 ? Math.max(0, items.length - 1) : unanswered };
}
