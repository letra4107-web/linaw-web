import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {loadTs} from './helpers/load-ts.mjs';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
function harness({failEffect=false,deferEffect=false}={}){
  const hooks=[],pendingEffects=[],calls=[],sounds=[],effectPlays=[],timers=new Map();let clock=0,timerId=0;let cursor=0,props,tree;
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  const react={
    useState(initial){const i=cursor++;if(!hooks[i])hooks[i]={value:initial};return [hooks[i].value,value=>{hooks[i].value=typeof value==='function'?value(hooks[i].value):value;}];},
    useRef(initial){const i=cursor++;return (hooks[i]??={current:initial});},
    useCallback(callback,deps){const i=cursor++;if(!same(hooks[i]?.deps,deps))hooks[i]={value:callback,deps};return hooks[i].value;},
    useEffect(run,deps){const i=cursor++;if(!same(hooks[i]?.deps,deps)){const old=hooks[i];hooks[i]={deps};pendingEffects.push(()=>{old?.cleanup?.();hooks[i].cleanup=run();});}},
  };
  const {PronunciationFeedback}=loadTs('src/components/PronunciationFeedback.tsx',{
    '../lib/feedbackMessages':loadTs('src/lib/feedbackMessages.ts'),react,'react-dom':{createPortal:children=>children},
    '../lib/readingAssistantSettings':{getReadingAssistantSettings:()=>({feedbackAutoPlay:true,slowReadingRate:0.4,defaultReadingRate:0.5})},'../lib/ttsPlayer':{playTtsSequence:(items,lang,options)=>new Promise((resolve,reject)=>calls.push({items,lang,...options,resolve,reject}))},
    './a11y/TTSButton':{TTSButton:()=>null},'./a11y/SlowTTSButton':{SlowTTSButton:()=>null},'./ConfettiOverlay':{ConfettiOverlay:()=>null},
    '../assets/applause-soft.wav':'applause','../assets/kids-cheering-soft.wav':'cheering',
  },{AbortController,document:{body:{}},Audio:class{constructor(){this.paused=true;this.loads=0;sounds.push(this)}play(){if(failEffect){failEffect=false;return Promise.reject(Object.assign(Error('blocked'),{name:'NotAllowedError'}));}this.paused=false;if(deferEffect)return new Promise((resolve,reject)=>effectPlays.push({resolve,reject}));return Promise.resolve();}pause(){this.paused=true}load(){this.loads++;this.error=null}},setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,at:clock+ms});return id;},clearTimeout:id=>timers.delete(id)});
  function find(node,label){if(!node||typeof node!=='object')return null;if(node.type==='button'&&(node.props['aria-label']===label||node.props.children===label))return node;for(const child of [node.props?.children].flat(Infinity)){const found=find(child,label);if(found)return found;}return null;}
  return {
    calls,sounds,effectPlays,advance(ms){clock+=ms;for(const [id,timer]of timers)if(timer.at<=clock){timers.delete(id);timer.fn();}},render(next){if(next)props=next;cursor=0;tree=PronunciationFeedback(props);return renderToStaticMarkup(tree);},
    flush(){pendingEffects.splice(0).forEach(run=>run());},button:label=>find(tree,label),cleanup(){hooks.forEach(slot=>slot?.cleanup?.());},
  };
}
const props=()=>({attemptId:'attempt-a',correct:true,message:'Magaling ang iyong pagsubok! Magsanay pa tayo.',accuracy:47,word:'Buko ang nasa ibabaw ng mesa.',transcript:'ube ang nasa mesa',hint:'Pakinggan at ulitin ang buong pangungusap.',rewardMessage:'Na-save ang pagsubok.'});

test('reading results show the actual total percentage, full target, transcript and guidance',()=>{
  const h=harness(),html=h.render(props());assert.match(html,/Kabuuang kawastuhan: 47%/);assert.match(html,/Buko ang nasa ibabaw ng mesa\./);assert.match(html,/ube ang nasa mesa/);assert.match(html,/Pakinggan at ulitin ang buong pangungusap/);assert.match(html,/Na-save ang pagsubok/);
  assert.match(h.render({...props(),accuracy:0}),/Kabuuang kawastuhan: 0%/);
  assert.doesNotMatch(h.render({...props(),accuracy:undefined}),/Kabuuang kawastuhan:/);
});
test('feedback stays visible during speech and closes after the entire model sequence completes',async()=>{
  const h=harness();h.render(props());h.flush();h.advance(1500);assert.equal(h.calls.length,1);assert.equal(h.calls[0].items.length,1);assert.doesNotMatch(h.calls[0].items.map(item=>item.text).join(' '),/porsiyento|%|47/);assert.match(h.render(),/reading-feedback-toast/);
  h.calls[0].resolve(true);await tick();assert.match(h.render(),/reading-feedback-toast/);h.advance(5999);assert.match(h.render(),/reading-feedback-toast/);h.advance(1);assert.equal(h.render(),'');h.flush();
});
test('audio failure preserves the full result and replay can finish and close it',async()=>{
  const h=harness();h.render(props());h.flush();h.advance(1500);h.calls[0].reject(Error('offline'));await tick();assert.match(h.render(),/Hindi natapos ang audio/);
  h.button('Pakinggan ang positibong mensahe').props.onClick();assert.equal(h.calls.length,2);assert.equal(h.calls[0].signal.aborted,true);h.calls[1].resolve(true);await tick();h.advance(6000);assert.equal(h.render(),'');
});
test('a replay or a newer attempt cannot be closed by an older playback callback',async()=>{
  const h=harness();h.render(props());h.flush();h.advance(1500);h.button('Pakinggan ang positibong mensahe').props.onClick();h.calls[0].resolve(true);await tick();assert.match(h.render(),/reading-feedback-toast/);
  h.render({...props(),attemptId:'attempt-b',accuracy:88});h.flush();h.advance(1500);assert.equal(h.calls.length,3);assert.equal(h.calls[1].signal.aborted,true);h.calls[1].resolve(true);await tick();assert.match(h.render(),/Kabuuang kawastuhan: 88%/);
  h.calls[2].resolve(true);await tick();h.advance(6000);assert.equal(h.render(),'');
});
test('manual dismissal aborts speech and an interrupted sequence does not auto-dismiss',async()=>{
  const h=harness();h.render(props());h.flush();h.advance(1500);h.calls[0].resolve(false);await tick();assert.match(h.render(),/reading-feedback-toast/);
  h.button('Pakinggan ang positibong mensahe').props.onClick();h.button('Isara ang mensahe').props.onClick();assert.equal(h.calls[1].signal.aborted,true);assert.equal(h.render(),'');h.cleanup();
});

test('incorrect feedback stays visible after applause and replay until the learner closes it',async()=>{
  const h=harness();h.render({...props(),correct:false});h.flush();
  assert.equal(h.calls.length,1);assert.equal(h.calls[0].items[0].text,props().message);
  await tick();
  h.calls[0].resolve(true);await tick();
  h.advance(5999);assert.equal(h.sounds[0].paused,false);h.advance(1);assert.equal(h.sounds[0].paused,true);
  h.advance(5000);assert.match(h.render(),/reading-feedback-toast/);
  h.button('Pakinggan ang positibong mensahe').props.onClick();
  assert.equal(h.calls.length,2);h.calls[1].resolve(true);await tick();
  h.advance(10000);assert.match(h.render(),/reading-feedback-toast/);
  h.button('Isara ang mensahe').props.onClick();assert.equal(h.render(),'');h.cleanup();
});

test('blocked autoplay offers a click to play instead of reporting a broken sound file',async()=>{
 const h=harness({failEffect:true});h.render({...props(),correct:false});h.flush();await tick();
 assert.match(h.render(),/Pindutin upang marinig ang cheering o palakpakan/);
 assert.doesNotMatch(h.render(),/Hindi ma-load ang sound effect/);
 h.button('Pakinggan ang sound effect').props.onClick();await tick();
 assert.doesNotMatch(h.render(),/Pindutin upang marinig/);assert.equal(h.sounds[0].paused,false);h.cleanup();
});

test('the sound effect starts while narration is pending and survives narration failure',async()=>{
 const h=harness();h.render(props());h.flush();await tick();
 assert.equal(h.calls.length,1);assert.equal(h.sounds[0].paused,false);
 h.calls[0].reject(Error('TTS unavailable'));await tick();
 assert.match(h.render(),/Hindi natapos ang audio/);assert.doesNotMatch(h.render(),/Hindi ma-load ang sound effect/);
 assert.equal(h.sounds[0].paused,false);h.advance(5500);assert.equal(h.sounds[0].paused,true);h.cleanup();
});

test('a canceled old attempt cannot display an effect error on a new result',async()=>{
 const h=harness({deferEffect:true});h.render(props());h.flush();
 h.render({...props(),attemptId:'attempt-b'});h.flush();
 assert.equal(h.sounds[0].paused,true);
 h.effectPlays[0].reject(Error('old failure'));h.effectPlays[1].resolve();await tick();
 assert.doesNotMatch(h.render(),/Hindi ma-load ang sound effect|Pindutin upang marinig/);assert.equal(h.sounds[1].paused,false);h.cleanup();
});

test('intentional playback interruption does not become a sound error',async()=>{
 const h=harness({deferEffect:true});h.render(props());h.flush();
 h.effectPlays[0].reject(Object.assign(Error('interrupted'),{name:'AbortError'}));await tick();
 assert.doesNotMatch(h.render(),/Hindi ma-load ang sound effect|Pindutin upang marinig/);h.cleanup();
});

test('retry reloads a failed media resource and gets its full playback duration',async()=>{
 const h=harness();h.render({...props(),correct:false});h.flush();await tick();h.advance(5000);
 h.sounds[0].error={code:2};h.sounds[0].onerror();assert.match(h.render(),/Hindi ma-load ang sound effect/);
 h.button('Pakinggan ang sound effect').props.onClick();await tick();
 assert.equal(h.sounds[0].loads,1);assert.doesNotMatch(h.render(),/Hindi ma-load ang sound effect/);
 h.advance(5999);assert.equal(h.sounds[0].paused,false);h.advance(1);assert.equal(h.sounds[0].paused,true);h.cleanup();
});

test('replaying during the grace period cancels the previous dismiss timer',async()=>{const h=harness();h.render(props());h.flush();h.advance(1500);h.calls[0].resolve(true);await tick();h.render();h.advance(2000);h.button('Pakinggan ang positibong mensahe').props.onClick();h.advance(6000);assert.match(h.render(),/reading-feedback-toast/);h.calls[1].resolve(true);await tick();h.advance(6000);assert.equal(h.render(),'');h.cleanup();});
