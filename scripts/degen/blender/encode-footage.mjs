import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [frames,output] = process.argv.slice(2);
assert(frames && output,'Usage: encode-footage.mjs frames-directory output.mp4');
const work = resolve(frames);
const phases = [['still','Standing'],['walk','Walk'],['sit','Sit'],['smoke','Smoke']];
const clips = [];
const ffmpeg = args => {
  const result = spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{stdio:'inherit'});
  assert.equal(result.status,0,String(result.error ?? 'Video encode failed'));
};
const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
for (const [pose,caption] of phases) {
  const file = resolve(work,pose+'.mp4');
  ffmpeg(['-framerate','16','-i',resolve(work,pose,'%04d.jpg'),
    '-vf','scale=560:560:flags=lanczos,pad=896:608:168:24:color=0x141116,'+
      'drawtext=fontfile='+font+":text='ZERO HOUR':x=25:y=26:fontsize=21:fontcolor=0xeadac8,"+
      'drawtext=fontfile='+font+":text='"+caption+"':x=25:y=56:fontsize=17:fontcolor=0xc7926d",
    '-threads','2','-c:v','libx264','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',file]);
  clips.push(pose+'.mp4');
}
const list = resolve(work,'chapters.txt');
await writeFile(list,clips.map(file => "file '"+file+"'").join('\n')+'\n');
ffmpeg(['-f','concat','-safe','1','-i',list,'-c','copy','-movflags','+faststart',resolve(output)]);
