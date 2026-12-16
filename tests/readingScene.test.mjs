import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {readingSceneIndex} = loadTs('src/lib/readingScene.ts');

test('uses relevant scenes for lessons and a neutral owl for unknown text', () => {
  for (const [text, expected] of [
    ['Naglinis ang mga bata sa tabi ng ilog.', 6],
    ['Magtanim ng gulay sa paaralan.', 4],
    ['Masaya ang aming pamilya tuwing nagbabasa.', 2],
    ['Naglaro kami sa parke.', 3],
    ['Isulat ang iyong pangalan.', 7],
    ['Nakinig siya sa guro.', 1],
    ['Pumasok sa paaralan.', 5],
    ['Buksan ang aklat.', 0],
    ['Malinis ang mesa.', 8],
  ]) assert.equal(readingSceneIndex(text), expected, text);
});
