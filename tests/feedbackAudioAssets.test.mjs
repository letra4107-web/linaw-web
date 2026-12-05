import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

for(const [name,minDuration] of [['kids-cheering',4],['applause',9]]){
 test(`${name} is a quiet, non-silent PCM effect even when mobile ignores the volume property`,()=>{
  const bytes=fs.readFileSync(new URL(`../src/assets/${name}-soft.wav`,import.meta.url));
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WAVE');
  assert.equal(bytes.readUInt16LE(20),1);assert.equal(bytes.readUInt16LE(22),1);assert.equal(bytes.readUInt16LE(34),16);
  assert.equal(bytes.readUInt32LE(40),bytes.length-44);
  const duration=(bytes.length-44)/bytes.readUInt32LE(28);assert.ok(duration>minDuration&&duration<12);
  let peak=0,energy=0;
  for(let offset=44;offset<bytes.length;offset+=2){const sample=bytes.readInt16LE(offset)/32768;peak=Math.max(peak,Math.abs(sample));energy+=sample*sample;}
  assert.ok(peak<=.21,`Effect exceeds the 20% amplitude ceiling: ${peak}`);
  assert.ok(Math.sqrt(energy/((bytes.length-44)/2))>.001,'The quieter effect must remain audible');
 });
}
