import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const {readingStoryArt}=loadTs('src/lib/readingStoryArt.ts');
test('chooses story-specific artwork for the actual curriculum passages',()=>{
 for(const [text,sheet,index] of [
  ['Maagang gumising si Ana upang tulungan ang kanyang ina sa bahay.','story-a',0],
  ['Maagang dumating si Ana sa kaniyang paaralan. Binati niya ang guro at mga kaklase.','story-a',4],
  ['Naglinis ang mga bata sa tabi ng ilog. Pinulot nila ang mga kalat at inilagay sa tamang basurahan.','story-a',8],
  ['Pagkalipas ng ilang linggo, masayang namitas ang mga bata ng unang ani.','story-b',7],
  ['Yoyo ni Tiyo.','phrase',3], ['Luha ng lola.','phrase',1],
  ['Puti ang kubo.','phrase-b',0], ['Wala ang pera ko.','phrase-b',2],
 ]) {const result=readingStoryArt(text);assert.equal(result?.sheet,sheet,text);assert.equal(result?.index,index,text);}
});
test('does not guess an unrelated exact scene for changed or unknown passages',()=>{
 assert.equal(readingStoryArt('Hindi naglinis ang mga bata sa tabi ng ilog.'),null);
 assert.equal(readingStoryArt('Yoyo ni Tiya.'),null);
 assert.equal(readingStoryArt(''),null);
});
