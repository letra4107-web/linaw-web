import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './helpers/load-ts.mjs';

const feedback = loadTs('src/lib/feedbackMessages.ts');

test('grade classification follows the stored student grade', () => {
  for (const grade of [1, 2]) assert.equal(feedback.readingBandForGrade(grade), 'Beginner');
  for (const grade of [3, 4]) assert.equal(feedback.readingBandForGrade(grade), 'Intermediate');
  for (const grade of [5, 6]) assert.equal(feedback.readingBandForGrade(grade), 'Advanced');
});

test('difficulty selects tone but never turns an incorrect result into praise for correctness', () => {
  const expected = ['Madali mong nabasa ang salita.', 'Nalampasan mo ang hamon.', 'Mahusay mong nabasa ang mahirap na salita.', 'Mahusay mong nabasa ang mahirap na bahagi.'];
  const deterministicMath = Object.create(Math);
  deterministicMath.random = () => 0.999;
  const deterministicFeedback = loadTs('src/lib/feedbackMessages.ts', {}, { Math: deterministicMath });
  for (const [difficulty, phrase] of [['easy', expected[0]], ['moderate', expected[1]], ['hard', expected[2]], ['very-hard', expected[3]]]) {
    const correctMessage = deterministicFeedback.readingFeedbackForLevel(100, 'Beginner', { gradeLevel: 4, correct: true, difficulty });
    assert.ok(correctMessage.includes(phrase));
    const incorrectMessage = deterministicFeedback.readingFeedbackForLevel(10, 'Advanced', { gradeLevel: 4, correct: false, difficulty });
    assert.ok(!/tama ang iyong pagbigkas|nakuha mo ang tamang sagot|nalampasan mo ang hamon|mahusay mong nabasa ang mahirap na salita/iu.test(incorrectMessage));
  }
});

test('feedback does not claim improvement without a higher previous score', () => {
  const withoutHistory = feedback.readingFeedbackForLevel(80, 'Intermediate', { gradeLevel: 3, correct: false });
  assert.ok(!/gumaganda|pag-unlad|pag-unlad/u.test(withoutHistory));
  const withHistory = feedback.readingFeedbackForLevel(80, 'Advanced', { gradeLevel: 6, correct: false, previousAccuracy: 65 });
  assert.equal(withHistory, 'May pag-unlad sa iyong pagbabasa!');
});

test('completed and repeated-error messages require their actual performance context', () => {
  const completed = feedback.readingFeedbackForLevel(40, 'Beginner', { gradeLevel: 2, correct: false, completed: true });
  assert.ok(completed.startsWith('Natapos mo ang gawain.'));
  const repeated = feedback.readingFeedbackForLevel(40, 'Beginner', { gradeLevel: 2, correct: false, repeatedErrors: 2 });
  assert.equal(repeated, 'Balikan natin ang salitang ito at subukan muli.');
  const firstError = feedback.readingFeedbackForLevel(40, 'Beginner', { gradeLevel: 2, correct: false, repeatedErrors: 1 });
  assert.notEqual(firstError, repeated);
});

test('random selection avoids repeating the previous message in the same pool', () => {
  const pool = ['Una', 'Ikalawa'];
  Math.random = () => 0;
  const first = feedback.randomFrom(pool, 'test-pool');
  const second = feedback.randomFrom(pool, 'test-pool');
  assert.notEqual(first, second);
});

test('accuracy bands keep their established thresholds', () => {
  for (const [score, band] of [[0, 'Kaya mo ito'], [24, 'Kaya mo ito'], [25, 'Ipagpatuloy ang pagsasanay'], [49, 'Ipagpatuloy ang pagsasanay'], [50, 'Magandang pagsisikap'], [74, 'Magandang pagsisikap'], [75, 'Mahusay'], [89, 'Mahusay'], [90, 'Napakahusay'], [100, 'Napakahusay']]) assert.equal(feedback.readingFeedbackBand(score), band);
  assert.equal(feedback.readingFeedbackBand(89, false), 'Malapit na');
  assert.equal(feedback.readingFeedbackBand(40, false), 'Kaya mo ito');
});
