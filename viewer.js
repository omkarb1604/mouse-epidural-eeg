'use strict';
const el = id => document.getElementById(id);
const rate = 512;
const demo = {
  duration:10, channels:[{label:'Synthetic cortex', unit:'µV', rate}],
  read:(_,start,seconds) => Float64Array.from({length:Math.ceil((start+seconds)*rate)-Math.ceil(start*rate)}, (_, j) => {
    const i=j+Math.ceil(start*rate);return 18*Math.sin(2*Math.PI*8*i/rate) + (i < 5*rate ? 2 : 18)*Math.sin(2*Math.PI*38*i/rate) + 3*Math.cos(2*Math.PI*2*i/rate);})
};
let recording = demo, source = 'Synthetic signal', revision = 0;

function plot(id, values, step, xName, yName, zeroBase, offset=0) {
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
  ctx.fillText(String(Number(offset.toFixed(2))),left,h-8);ctx.textAlign='right';ctx.fillText(Number((offset+(values.length-1)*step).toFixed(2))+' '+xName,right,h-8);
}
function drawHeat(samples,channel,canvas,offset){
  const {frames,step,hop,width} = powerSpectrum(samples,channel.rate,true);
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
  ctx.fillText(channel.label+' · Hz',left,30);
  const maxHz=(bins-1)*step;
  ctx.fillText(maxHz.toFixed(0),4,top+14);ctx.fillText('0',18,bottom);
  const start=offset+width/(2*channel.rate), end=start+(frames.length-1)*hop/channel.rate;
  ctx.fillText(start.toFixed(2)+' s',left,bottom+30);
  ctx.textAlign='right';ctx.fillText(end.toFixed(2)+' s',right,bottom+30);ctx.textAlign='left';
  for(let i=0;i<bottom-top;i++){
    ctx.fillStyle=color(80*(1-i/(bottom-top-1)));ctx.fillRect(right+12,top+i,18,1);
  }
  ctx.fillStyle='#203a40';ctx.fillText('80+',right+35,top+15);ctx.fillText('0',right+35,bottom);
  ctx.fillText(channel.unit+'²/Hz',right-5,top-20);
}

function buildPanels(channels){
  const grid=el('heatGrid');
  grid.replaceChildren(...channels.map((channel,i)=>{
    const panel=document.createElement('figure'), canvas=document.createElement('canvas');
    const label=document.createElement('figcaption'), save=document.createElement('button');
    label.textContent=channel.label;
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Time–frequency spectrogram: '+channel.label);
    save.textContent='Download PNG';save.setAttribute('aria-label','Download '+channel.label+' spectrogram');
    save.onclick=()=>{const link=document.createElement('a');link.download='spectrogram-channel-'+(i+1)+'-from-'+el('start').value+'s.png';link.href=canvas.toDataURL();link.click();};
    panel.append(label,canvas,save);return panel;
  }));
}
function render(){
  if (!recording) return;
  const channel = recording.channels[el('channel').selectedIndex];
  const seconds=Number(el('length').value), maxStart=Math.max(0,recording.duration-seconds);
  const start=Math.min(maxStart, Math.max(0,Number(el('start').value)||0));
  for(const id of ['start','seek']){el(id).max=maxStart;el(id).value=start;el(id).disabled=maxStart===0;}
  const samples = recording.read(channel,start,seconds);
  const {density, step} = powerSpectrum(samples,channel.rate);
  const visible = density.slice(0,Math.floor(100/step)+1);
  const trace = samples.subarray(0,Math.max(1,Math.floor(channel.rate*2)));
  const canvases=el('heatGrid').querySelectorAll('canvas');
  recording.channels.forEach((c,i)=>{
    const data=c===channel?samples:recording.read(c,start,seconds);
    if(data.length>=4)drawHeat(data,c,canvases[i],Math.ceil(start*c.rate)/c.rate);
    else {const ctx=canvases[i].getContext('2d');ctx.clearRect(0,0,canvases[i].width,canvases[i].height);ctx.fillText('Too few samples',5,20);}
  });
  plot('trace',trace,1/channel.rate,'s',channel.unit,false,start);
  plot('spectrum',visible,step,'Hz',channel.unit+'²/Hz',true);
  el('status').textContent=source+' · '+channel.rate.toLocaleString()+' Hz · '+start.toFixed(2)+'–'+(start+seconds).toFixed(2)+' s of '+recording.duration.toFixed(2)+' s. Files stay in this browser.';
  el('timeInfo').textContent='From '+start.toFixed(2)+' s, showing '+(trace.length/channel.rate).toFixed(2)+' s.';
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
  for(const id of ['trace','heatGrid','spectrum','bands']) el(id).closest('section').hidden=!next;
  el('navigation').hidden=!next;el('channel').disabled=!next;
  if (!next) {
    el('channel').replaceChildren();
    el('status').textContent='No recording loaded.';
    return;
  }
  el('channel').replaceChildren(...next.channels.map(c=>new Option(c.label)));
  buildPanels(next.channels);
  const lengths=[10,30,60].filter(x=>x<next.duration);
  if(next.duration<=600) lengths.push(next.duration);
  el('length').replaceChildren(...lengths.map(x=>new Option(x===next.duration?'Full recording ('+x+' s)':x+' s',x)));
  el('length').value=Math.min(60,next.duration);el('start').value=0;
  render();
}
el('length').onchange=render;el('start').onchange=render;
el('seek').oninput=()=>{el('start').value=el('seek').value;};
el('seek').onchange=render;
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
