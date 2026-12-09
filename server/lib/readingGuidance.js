const {syllabifyWord}=require('./syllabify');
function readingGuidance(expectedText,comparison) {
 const words=String(expectedText).normalize('NFC').match(/[\p{L}\p{M}]+/gu)||[];
 return (comparison.issues||[]).filter(issue=>issue.expected).map(issue=>{
  const word=words[issue.position-1] || issue.expected;
  return {word,syllables:syllabifyWord(word),kind:issue.kind};
 });
}
module.exports={readingGuidance};
