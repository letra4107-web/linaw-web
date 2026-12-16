import fs from 'node:fs';
import {createServer} from 'node:http';
import {chromium} from './node_modules/playwright/index.mjs';

// Bake the 20% gain into portable PCM files: iOS can ignore HTMLAudioElement.volume.
// Retain the original MP3s. Mono, 22.05 kHz is sufficient for these short effects.
const names=['kids-cheering','applause'];
const server=createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.slice(1).replace(/\.mp3$/,'');
 if(!names.includes(name)){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Audio preparation</title>');return;}
 res.setHeader('Content-Type','audio/mpeg');res.end(fs.readFileSync(`src/assets/${name}.mp3`));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/`);
 for(const name of names){
  const result=await page.evaluate(async name=>{
   const decoder=new AudioContext();
   const original=await decoder.decodeAudioData(await (await fetch(`/${name}.mp3`)).arrayBuffer());
   const rate=22050;const offline=new OfflineAudioContext(1,Math.ceil(original.duration*rate),rate);
   const source=offline.createBufferSource();source.buffer=original;
   const gain=offline.createGain();gain.gain.value=.2;source.connect(gain);gain.connect(offline.destination);source.start();
   const rendered=await offline.startRendering();const samples=rendered.getChannelData(0);
   const bytes=new ArrayBuffer(44+samples.length*2);const view=new DataView(bytes);
   const label=(offset,text)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));};
   label(0,'RIFF');view.setUint32(4,36+samples.length*2,true);label(8,'WAVE');label(12,'fmt ');
   view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);label(36,'data');view.setUint32(40,samples.length*2,true);
   for(let i=0;i<samples.length;i++){const value=Math.max(-1,Math.min(1,samples[i]));view.setInt16(44+i*2,Math.round(value*(value<0?32768:32767)),true);}
   let binary='';const output=new Uint8Array(bytes);for(let i=0;i<output.length;i+=8192)binary+=String.fromCharCode(...output.subarray(i,i+8192));
   await decoder.close();return {base64:btoa(binary),duration:rendered.duration,bytes:output.length};
  },name);
  fs.writeFileSync(`src/assets/${name}-soft.wav`,Buffer.from(result.base64,'base64'));
  console.log(JSON.stringify({name,gain:.2,duration:result.duration,bytes:result.bytes}));
 }
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
