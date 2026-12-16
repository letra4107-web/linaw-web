import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';

test('sentence syllables stay grouped by word and retain karaoke indices',()=>{
 const {groupSyllables}=loadTs('src/lib/groupSyllables.ts');
 const groups=groupSyllables('Buko at ube.', ['Bu','ko','at','u','be']);
 assert.deepEqual(JSON.parse(JSON.stringify(groups)),[
  {word:'Buko',suffix:'',parts:[{text:'Bu',index:0},{text:'ko',index:1}]},
  {word:'at',suffix:'',parts:[{text:'at',index:2}]},
  {word:'ube',suffix:'.',parts:[{text:'u',index:3},{text:'be',index:4}]},
 ]);
 assert.equal(groupSyllables('Buko at ube.',['Bu','ko','mali']),null);
});
