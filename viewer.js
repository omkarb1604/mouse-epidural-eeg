'use strict';
const el = id => document.getElementById(id);
const rate = 512;
const demo = {
  channels:[{label:'Synthetic cortex', unit:'µV', rate}],
  read:() => Float64Array.from({length:10*rate}, (_, i) =>
    18*Math.sin(2*Math.PI*8*i/rate) + (i < 5*rate ? 2 : 18)*Math.sin(2*Math.PI*38*i/rate) + 3*Math.cos(2*Math.PI*2*i/rate))
};
let recording = demo, source = 'Synthetic signal', revision = 0;

function plot(id, values, step, xName, yName, zeroBase) {
  const canvas = el(id), w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(w*ratio); canvas.height = Math.round(h*ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio,ratio);
  const left=64, top=26, bottom=h-32, right=w-12;
  let lo=zeroBase ? 0 : Infinity, hi=-Infinity;
  for(const value of values){lo=Math.min(lo,value);hi=Math.max(hi,value);}
  if(lo===hi){lo-=1;hi+=1;}
  const y = value => bottom-(value-lo)/(hi-lo)*(bottom-top);
  ctx.font='13px system-ui';ctx.fillStyle='#384f57';
  ctx.fillText(yName,4,14);
  for(let i=0;i<=4;i++){
    const value=lo+(hi-lo)*i/4, py=y(value);
    ctx.fillText(Number(value.toPrecision(3)).toString(),2,py+4);
    ctx.strokeStyle='#dce4e5';ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(right,py);ctx.stroke();
  }
  ctx.beginPath();
  values.forEach((v,i) => {
    const x = left+i/Math.max(1,values.length-1)*(right-left);
    if(i===0)ctx.moveTo(x,y(v));else ctx.lineTo(x,y(v));
  });
  ctx.strokeStyle='#126a70';ctx.lineWidth=1.4;ctx.stroke();
  ctx.fillText('0',left,h-8);ctx.textAlign='right';ctx.fillText(Number(((values.length-1)*step).toFixed(2))+' '+xName,right,h-8);
}
function drawHeat(samples,channel){
  const {frames,step,hop,width} = powerSpectrum(samples,channel.rate,true);
  const canvas = el('heat');
  const w = canvas.width = Math.max(300,canvas.clientWidth*2);
  const h = canvas.height = 520;
  const ctx = canvas.getContext('2d');
  const left=64, right=w-90, top=50, bottom=h-55;
  const bins=frames[0].length;
  const color = power => {
    const x = Math.max(0,Math.min(1,power/80));
    const rgb = [3,2,1].map(k=>Math.round(255*Math.max(0,Math.min(1,1.5-Math.abs(4*x-k)))));
    return 'rgb('+rgb.join(',')+')';
  };
  ctx.fillStyle='white';ctx.fillRect(0,0,w,h);
  const image=document.createElement('canvas');
  image.width=frames.length;image.height=bins;
  const pixels=image.getContext('2d');
  frames.forEach((frame,i)=>frame.forEach((power,k)=>{
    pixels.fillStyle=color(power);pixels.fillRect(i,bins-1-k,1,1);
  }));
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(image,left,top,right-left,bottom-top);
  ctx.font='18px system-ui';ctx.fillStyle='#203a40';
  ctx.fillText(channel.label+' · Frequency (Hz)',left,30);
  const maxHz=(bins-1)*step;
  ctx.fillText(maxHz.toFixed(0),4,top+14);ctx.fillText('0',18,bottom);
  const start=width/(2*channel.rate), end=start+(frames.length-1)*hop/channel.rate;
  ctx.fillText(start.toFixed(2)+' s',left,bottom+30);
  ctx.textAlign='right';ctx.fillText(end.toFixed(2)+' s',right,bottom+30);ctx.textAlign='left';
  for(let i=0;i<bottom-top;i++){
    ctx.fillStyle=color(80*(1-i/(bottom-top-1)));ctx.fillRect(right+12,top+i,18,1);
  }
  ctx.fillStyle='#203a40';ctx.fillText('80+',right+35,top+15);ctx.fillText('0',right+35,bottom);
  el('heatInfo').textContent='Time runs left to right. Color shows power density from 0 to 80 '+channel.unit+'²/Hz. Values above 80 use the hottest color. Time labels mark the first and last window centers.';
}
el('saveHeat').addEventListener('click',()=>{
  const link=document.createElement('a');
  link.download='spectrogram-channel-'+(el('channel').selectedIndex+1)+'.png';
  link.href=el('heat').toDataURL('image/png');link.click();
});
function render(){
  if (!recording) return;
  const channel = recording.channels[el('channel').selectedIndex];
  const samples = recording.read(channel);
  const {density, step} = powerSpectrum(samples,channel.rate);
  const visible = density.slice(0,Math.floor(100/step)+1);
  const trace = samples.subarray(0,Math.max(1,Math.floor(channel.rate*2)));
  drawHeat(samples,channel);
  plot('trace',trace,1/channel.rate,'s',channel.unit,false);
  plot('spectrum',visible,step,'Hz',channel.unit+'²/Hz',true);
  el('status').textContent=source+' · '+channel.rate.toLocaleString()+' Hz · '+(samples.length/channel.rate).toFixed(2)+' s analyzed. Files stay in this browser.';
  el('timeInfo').textContent='Showing the first '+(trace.length/channel.rate).toFixed(2)+' s.';
  let peak=0; visible.forEach((v,i)=>{if(v>visible[peak])peak=i});
  el('peak').textContent=visible[peak]>0?'Strongest displayed frequency: '+(peak*step).toFixed(2)+' Hz.':'No spectral power in the displayed range.';
  el('units').textContent='Power ('+channel.unit+'²)';
  el('bands').replaceChildren(...bandLimits.map(([name,low,high])=>{
    const power = integrateBand(density,step,low,high);
    const tr=document.createElement('tr');
    for(const text of [name,low+'–'+high,power===null?'Above Nyquist':power.toPrecision(4)]){
      const td=document.createElement('td');td.textContent=text;tr.append(td);
    }
    return tr;
  }));
}
function selectRecording(next, name){
  recording=next;source=name;
  for(const id of ['trace','heat','spectrum','bands']) el(id).closest('section').hidden=!next;
  el('channel').disabled=!next;
  if (!next) {
    el('channel').replaceChildren();
    el('status').textContent='No recording loaded.';
    return;
  }
  el('channel').replaceChildren(...next.channels.map(c=>new Option(c.label)));
  render();
}
el('upload').addEventListener('change',async e=>{
  const version=++revision, file=e.target.files[0];if(!file)return;
  el('error').textContent='';
  try{
    if(file.size>256*1024*1024)throw Error('Choose an EDF file under 256 MiB.');
    const bytes=await file.arrayBuffer();
    if(version!==revision)return;
    const next=parseEDF(bytes);
    selectRecording(next,file.name);
  }catch(err){if(version===revision){selectRecording(null,'');el('upload').value='';el('error').textContent=err.message;}}
});
el('sample').addEventListener('click',()=>{revision++;el('upload').value='';el('error').textContent='';selectRecording(demo,'Synthetic signal');});
el('channel').addEventListener('change',()=>{try{render();el('error').textContent='';}catch(err){selectRecording(null,'');el('upload').value='';el('error').textContent=err.message;}});
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(render,150);});
selectRecording(demo,'Synthetic signal');
