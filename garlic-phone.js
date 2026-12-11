(()=>{
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function render(g,myId){
 const x=g.garlic||{},writer=g.players.find(p=>p.id===x.writerId),isWriter=myId===x.writerId,submitted=!!x.drawings?.[myId];
 const names=g.players.filter(p=>p.id!==x.writerId),count=Object.keys(x.drawings||{}).length,needed=names.length;
 let body='';
 if(x.stage==='prompt'){
  body=isWriter?'<div class="gp-panel"><div class="gp-big">✍️ Your turn to describe</div><p>Write something for everyone else to draw. You are randomly selected each round.</p><input id="gpPrompt" maxlength="100" placeholder="Example: A cat driving a spaceship"><label>DRAW TIME</label><select id="gpDuration"><option value="30">30 seconds</option><option value="45">45 seconds</option><option value="60" selected>60 seconds</option><option value="90">90 seconds</option><option value="120">2 minutes</option><option value="180">3 minutes</option></select><button class="game-btn primary" data-garlic-submit>Send prompt →</button></div>':'<div class="gp-wait"><div class="gp-big">🎲 Choosing the prompt</div><p>'+esc(writer?.name||'A random player')+' is writing what everyone should draw.</p></div>';
 }else if(x.stage==='countdown'){
  body='<div class="gp-prompt"><small>DRAW THIS</small><strong>'+esc(x.prompt)+'</strong><div class="gp-countdown">'+Math.max(1,Math.ceil((x.countdownEnds-Date.now())/1000))+'</div><p>Get ready… drawing starts when the countdown ends.</p></div>';
 }else if(x.stage==='drawing'){
  body='<div class="gp-prompt"><small>YOUR DRAWING PROMPT</small><strong>'+esc(x.prompt)+'</strong><div class="gp-clock" data-gp-deadline="'+x.drawEnds+'">'+Math.max(0,Math.ceil((x.drawEnds-Date.now())/1000))+'s left</div></div>';
  if(isWriter)body+='<div class="gp-wait"><div class="gp-big">👀 Everyone is drawing!</div><p>You wrote the prompt, so wait for the drawings to come in.</p><b>'+count+' / '+needed+' submitted</b></div>';
  else if(submitted)body+='<div class="gp-wait"><div class="gp-big">✅ Drawing submitted</div><p>Waiting for the others or the timer to finish.</p><b>'+count+' / '+needed+' submitted</b></div>';
  else body+='<div class="gp-canvas-wrap"><canvas id="gpCanvas" width="800" height="480"></canvas><div class="gp-tools"><button class="game-btn" data-garlic-clear>Clear</button><span>Draw with your mouse or finger</span><button class="game-btn primary" data-garlic-done>I am done ✓</button></div></div>';
 }else if(x.stage==='voting'){
  if(isWriter){
   body='<div class="gp-wait"><div class="gp-big">🏆 Pick the best drawing</div><p>Choose your favourite. You are the judge this round.</p></div><div class="gp-gallery">'+Object.entries(x.drawings||{}).map(([id,d],i)=>'<button class="gp-art" data-garlic-vote="'+esc(id)+'"><img src="'+d.image+'"><b>Drawing '+(i+1)+' · '+esc(g.players.find(p=>p.id===id)?.name||'Player')+'</b><span>Choose this one</span></button>').join('')+'</div>';
  }else body='<div class="gp-wait"><div class="gp-big">🗳️ The judge is choosing</div><p>'+esc(writer?.name||'The prompt writer')+' is picking the best drawing.</p><b>'+count+' drawings received</b></div><div class="gp-gallery">'+Object.entries(x.drawings||{}).map(([id,d],i)=>'<div class="gp-art"><img src="'+d.image+'"><b>Drawing '+(i+1)+'</b></div>').join('')+'</div>';
 }else if(x.stage==='finished'){
  const win=x.winnerId,wd=x.drawings?.[win],winner=g.players.find(p=>p.id===win);
  body='<div class="gp-wait"><div class="gp-big">🏆 '+esc(winner?.name||'Winner')+' was picked!</div><p>'+esc(writer?.name||'The judge')+' chose the best drawing.</p></div>'+(wd?'<div class="gp-winner-art"><img src="'+wd.image+'"><b>'+esc(winner?.name||'Winner')+'</b></div>':'');
 }
 return '<div class="game-shell gp-shell"><div class="game-banner"><div class="game-logo">🎨</div><div class="game-heading"><strong>Garlic Phone</strong><small>Write it. Draw it. Pick the best!</small></div><span class="game-status '+(g.status==='playing'?'live':'wait')+'">'+(x.stage==='finished'?'FINISHED':'● '+String(x.stage||'WAITING').toUpperCase())+'</span><div class="game-actions">'+(g.hostId===myId&&x.stage!=='finished'?'<button class="game-btn danger" id="gameQuit">Close</button>':'')+'</div></div><div class="game-roster">'+g.players.map(p=>'<span class="game-player '+(p.id===x.writerId?'host':'')+'">'+esc(p.name)+(p.id===x.writerId?' · WRITER':'')+'</span>').join('')+'</div><div class="gp-stage">'+body+'</div><div class="game-bottom"><span>'+(isWriter?'You are the prompt writer':g.players.some(p=>p.id===myId)?'You are drawing':'You are spectating')+'</span><span>'+count+' / '+needed+' drawings</span></div></div>';
}
function bind(root,send){
 const canvas=root.querySelector('#gpCanvas');
 if(canvas){
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#20212a';ctx.lineWidth=7;let down=false,last=null;
  const pos=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height}};
  canvas.onpointerdown=e=>{down=true;last=pos(e);canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(!down)return;const p=pos(e);ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);ctx.stroke();last=p};
  const end=()=>{down=false;last=null};canvas.onpointerup=end;canvas.onpointercancel=end;
  root.querySelector('[data-garlic-clear]')?.addEventListener('click',()=>{ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)});
  root.querySelector('[data-garlic-done]')?.addEventListener('click',()=>send({type:'drawing',image:canvas.toDataURL('image/jpeg',.68)}));
 }
 root.querySelector('[data-garlic-submit]')?.addEventListener('click',()=>{const prompt=root.querySelector('#gpPrompt')?.value.trim(),duration=Number(root.querySelector('#gpDuration')?.value||60);if(!prompt)return alert('Write a prompt first.');send({type:'prompt',prompt,duration})});
 root.querySelectorAll('[data-garlic-vote]').forEach(b=>b.addEventListener('click',()=>send({type:'vote',winnerId:b.dataset.garlicVote})));
}
window.GarlicPhone={render,bind};
})();