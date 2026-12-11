(()=>{
'use strict';
const COLORS=['red','yellow','green','blue'];
const LABEL={skip:'SKIP',reverse:'REV',draw2:'+2',wild:'WILD',draw4:'+4',swap:'SWAP',shuffle:'SHUFFLE'};
const COLORS_HEX={red:'#ed4b50',yellow:'#f4c542',green:'#28b879',blue:'#3988e8'};
let timer=null,lastTick=0;
const rand=a=>a[Math.floor(Math.random()*a.length)];
const uid=()=>Math.random().toString(36).slice(2)+Date.now().toString(36);
function makeDeck(playerCount=2){
 const d=[];
 for(const c of COLORS){
  d.push({id:uid(),c,v:'0'});
  for(let n=1;n<=9;n++)for(let k=0;k<2;k++)d.push({id:uid(),c,v:String(n)});
  for(const v of ['skip','reverse','draw2'])for(let k=0;k<2;k++)d.push({id:uid(),c,v});
 }
 for(let i=0;i<4;i++)d.push({id:uid(),c:'wild',v:'wild'},{id:uid(),c:'wild',v:'draw4'},{id:uid(),c:'wild',v:'swap'},{id:uid(),c:'wild',v:'shuffle'});
 while(d.length<playerCount*7+35){const extra=d.map(c=>({...c,id:uid()}));d.push(...extra)}return d.sort(()=>Math.random()-.5);
}
function ensureCoverage(u,pid){const h=u.hands[pid];for(const c of COLORS){if(h.some(x=>x.c===c))continue;const ix=h.findIndex(x=>x.c==='wild'||h.filter(y=>y.c===x.c).length>1);const di=u.deck.findIndex(x=>x.c===c);if(ix>=0&&di>=0){const old=h[ix];h[ix]=u.deck.splice(di,1)[0];u.deck.push(old)}}}
function drawOne(u,g){
 if(!u.deck.length){const top=u.discard.pop();u.deck=u.discard.splice(0).sort(()=>Math.random()-.5);u.discard=[top]}
 if(!u.deck.length||u.hands[g.players[u.turn].id].length>=15)return null;
 const hand=u.hands[g.players[u.turn].id];
 const missing=COLORS.filter(c=>!hand.some(x=>x.c===c));
 let idx=-1;
 if(hand.length>=14&&missing.length){
  idx=u.deck.findIndex(x=>x.c===missing[0]);
 }
 if(idx<0)idx=0;
 const [card]=u.deck.splice(idx,1);
 if(card){hand.push(card);if(hand.length===15)ensureCoverage(u,g.players[u.turn].id)}
 return card;
}
function next(u,steps=1){u.turn=(u.turn+u.direction*steps+u.players.length*steps)%u.players.length;u.deadline=Date.now()+30000;u.drawn=null}
function top(u){return u.discard[u.discard.length-1]}
function canPlay(card,u){const t=top(u);return card.c==='wild'||card.c===u.color||card.v===t.v}
function start(g){
 const deck=makeDeck(g.players.length),hands={};
 g.players.forEach(p=>hands[p.id]=deck.splice(0,7));
 let first=deck.shift();while(first&&first.c==='wild'){deck.push(first);first=deck.shift()}
 g.uno={deck,discard:[first],hands,turn:0,direction:1,color:first.c,deadline:Date.now()+30000,drawn:null,notice:'Your turn starts when the host begins.',lastAction:'',winner:null,unoCalled:{}};
}
function swapHands(u,pid,target){
 if(!u.hands[target])return;
 const h=u.hands[pid];u.hands[pid]=u.hands[target];u.hands[target]=h;
}
function shuffleHands(u){
 const all=u.players.flatMap(p=>u.hands[p.id]);all.sort(()=>Math.random()-.5);
 let at=0;u.players.forEach(p=>{const n=u.hands[p.id].length;u.hands[p.id]=all.slice(at,at+n);at+=n});
}
function act(g,pid,a){
 const u=g.uno;if(!u||g.status!=='playing'||g.players[u.turn]?.id!==pid)return false;
 const hand=u.hands[pid];if(!hand)return false;
 if(a.type==='draw'){
  if(u.drawn)return false;
  const card=drawOne(u,g);u.drawn=card?.id||'none';u.notice=card?'Drew one card. Play it if it matches, or pass.':'Your hand is full or the deck is empty.';
  u.deadline=Date.now()+30000;return true;
 }
 if(a.type==='pass'){
  if(!u.drawn)return false;next(u);u.lastAction='Turn passed';return true;
 }
 if(a.type==='uno'){u.unoCalled[pid]=true;u.notice=(g.players.find(p=>p.id===pid)?.name||'Player')+' called UNO!';return true}
 if(a.type==='play'){
  const i=hand.findIndex(c=>c.id===a.cardId);if(i<0)return false;
  const card=hand[i];if(u.drawn&&u.drawn!=='none'&&u.drawn!==card.id)return false;
  if(!canPlay(card,u))return false;if(card.v==='swap'&&(!a.target||a.target===pid||!u.hands[a.target]))return false;
  if(card.c==='wild'&&!COLORS.includes(a.color))return false;
  hand.splice(i,1);u.discard.push(card);u.color=card.c==='wild'?a.color:card.c;u.drawn=null;
  const name=g.players.find(p=>p.id===pid)?.name||'Player';
  u.lastAction=name+' played '+(LABEL[card.v]||card.v);
  if(hand.length===0){u.winner=pid;g.status='finished';g.announcement=name+' won UNO!';return true}
  if(hand.length===1&&!u.unoCalled[pid]){const penalty=drawOneFor(u,pid,2);u.notice=name+' forgot UNO and drew '+penalty+' cards!'}
  u.unoCalled[pid]=false;
  if(card.v==='swap'){
   const target=a.target;
   swapHands(u,pid,target);u.notice=name+' swapped hands with '+(g.players.find(p=>p.id===target)?.name||'a player')+'.';
  }
  if(card.v==='shuffle'){shuffleHands(u);u.notice='All hands were shuffled!'}
  if(card.v==='skip'){next(u,2);return true}
  if(card.v==='reverse'){u.direction*=-1;if(g.players.length===2){next(u,2)}else next(u);return true}
  if(card.v==='draw2'||card.v==='draw4'){
   const targetIndex=(u.turn+u.direction+g.players.length)%g.players.length,target=g.players[targetIndex],count=card.v==='draw2'?2:4;
   const got=drawOneFor(u,target.id,count);u.notice=(target.name||'Player')+' drew '+got+' cards.';
   next(u,2);return true;
  }
  next(u);return true;
 }
 return false;
}
function drawOneFor(u,pid,n){let got=0;while(got<n&&u.hands[pid].length<15){if(!u.deck.length){const t=u.discard.pop();u.deck=u.discard.splice(0).sort(()=>Math.random()-.5);u.discard=[t]}if(!u.deck.length)break;const missing=COLORS.filter(c=>!u.hands[pid].some(x=>x.c===c));let ix=missing.length&&u.hands[pid].length>=14?u.deck.findIndex(x=>x.c===missing[0]):0;if(ix<0)ix=0;u.hands[pid].push(u.deck.splice(ix,1)[0]);got++;if(u.hands[pid].length===15)ensureCoverage(u,pid)}return got}
function tick(g,onChange){
 const u=g.uno;if(!u||g.status!=='playing'||Date.now()<u.deadline)return;
 const p=g.players[u.turn];if(!p)return;
 if(u.hands[p.id].length<15)drawOneFor(u,p.id,1);
 u.notice=(p.name||'Player')+' ran out of time, drew a card and was skipped.';
 next(u);onChange();
}
function cardHTML(c,small=false){
 const wild=c.c==='wild',label=LABEL[c.v]||c.v;
 return '<div class="uno-card '+(wild?'uno-wild':'')+' '+(small?'mini':'')+'" style="--uno-card:'+(COLORS_HEX[c.c]||'#252535')+'"><span class="uno-corner">'+label+'</span><b>'+(wild?'✦':label)+'</b><span class="uno-corner bottom">'+label+'</span></div>';
}
function render(g,me,owner){
 const u=g.uno;if(!u){const joined=g.players.some(p=>p.id===me),full=g.players.length>=g.maxPlayers;return '<div class="uno-wrap"><div class="uno-topline"><div><div class="uno-kicker">CHATAPP2 ARCADE · CARD TABLE</div><h2>UNO <span>2–25 PLAYERS</span></h2><p>Find your seat at the table. The host starts when all seats are filled.</p></div><div class="uno-turn-clock"><strong>UNO</strong><small>READY</small></div></div><div class="uno-table"><div class="uno-opponents">'+g.players.map(p=>'<div class="uno-seat '+(p.id===g.hostId?'active':'')+'"><span class="uno-seat-avatar">●</span><b>'+esc(p.name)+'</b><small>'+(p.id===me?'YOU':'READY')+'</small></div>').join('')+'</div><div class="uno-play-area"><div class="uno-center-info"><div class="uno-direction">🃏</div><div class="uno-status">'+g.players.length+' / '+g.maxPlayers+' PLAYERS</div><p>'+(owner?(full?'All seats filled. Start the game!':'Waiting for '+(g.maxPlayers-g.players.length)+' more players.'):'Waiting for the host to start the game.')+'</p></div></div></div><div class="uno-controls"><div class="uno-control-left">'+(!joined&&!full?'<button class="game-btn primary" id="gameJoin">Join UNO</button>':'')+(owner?'<button class="game-btn primary" id="gameStart" '+(!full?'disabled':'')+'>Start UNO</button>':'')+(owner?'<button class="game-btn danger" id="gameQuit">Close</button>':'')+'</div></div><div class="uno-footer"><span>'+(owner?'You host this UNO table':'Hosted by '+esc(g.players.find(p=>p.id===g.hostId)?.name||'player'))+'</span><span>30-second turns · maximum 15 cards per hand</span></div></div>'}
 const active=g.players[u.turn],myTurn=active?.id===me&&g.status==='playing',hand=u.hands[me]||[],topCard=top(u);
 const remain=Math.max(0,Math.ceil((u.deadline-Date.now())/1000));
 const roster=g.players.map((p,i)=>'<div class="uno-seat '+(i===u.turn?'active':'')+' '+(p.id===me?'self':'')+'"><span class="uno-seat-avatar">'+(p.id===g.hostId?'★':'●')+'</span><b>'+esc(p.name)+'</b><small>'+(p.id===me?'YOU':(u.hands[p.id]?.length||0)+' cards')+'</small></div>').join('');
 const cards=hand.map(c=>'<button class="uno-card-button" data-uno-play="'+c.id+'" '+(!myTurn||!canPlay(c,u)||(u.drawn&&u.drawn!=='none'&&u.drawn!==c.id)?'disabled':'')+'>'+cardHTML(c)+'</button>').join('');
 const colors=COLORS.map(c=>'<button class="uno-color '+c+'" data-uno-color="'+c+'" aria-label="'+c+'"></button>').join('');
 const targets=g.players.filter(p=>p.id!==me).map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('');
 return '<div class="uno-wrap"><div class="uno-topline"><div><div class="uno-kicker">CHATAPP2 ARCADE · CARD TABLE</div><h2>UNO <span>25 PLAYER EDITION</span></h2><p>Match the color, number or symbol. Be the first to empty your hand.</p></div><div class="uno-turn-clock '+(remain<=8?'urgent':'')+'"><strong>'+remain+'</strong><small>SECONDS</small></div>'+(owner?'<button class="game-btn danger" id="gameQuit">Close game</button>':'')+'</div><div class="uno-table"><div class="uno-table-glow"></div><div class="uno-opponents">'+roster+'</div><div class="uno-play-area"><div class="uno-pile"><small>DISCARD PILE</small>'+cardHTML(topCard)+'<b class="uno-color-label">'+u.color.toUpperCase()+'</b></div><div class="uno-center-info"><div class="uno-direction">'+(u.direction===1?'↻':'↺')+'</div><div class="uno-status">'+(g.status==='finished'?esc(g.announcement||'Game over'):myTurn?'YOUR TURN':esc(active?.name||'')+'’S TURN')+'</div><p>'+(u.notice||'')+'</p><div class="uno-deck-button"><div class="uno-deck-back"><span>UNO</span></div><small>'+u.deck.length+' IN DECK</small></div></div></div><div class="uno-bottom-seat"><span>YOUR HAND</span><b>'+hand.length+' / 15 cards</b></div></div><div class="uno-controls"><div class="uno-control-left"><button class="uno-action" data-uno-draw '+(!myTurn||u.drawn?'disabled':'')+'>＋ Draw card</button><button class="uno-action secondary" data-uno-pass '+(!myTurn||!u.drawn?'disabled':'')+'>Pass turn</button><button class="uno-action call" data-uno-call '+(!myTurn||hand.length!==2||u.unoCalled[me]?'disabled':'')+'>UNO!</button></div><div class="uno-color-picker"><small>CHOOSE WILD COLOR</small>'+colors+'</div></div><div class="uno-hand">'+cards+'</div><div class="uno-special-row"><span>Special cards:</span> <b>SKIP</b> skips · <b>REV</b> reverses · <b>+2 / +4</b> draws · <b>SWAP</b> swaps hands · <b>SHUFFLE</b> redistributes all hands</div><div class="uno-target-row"><label>Swap hands with</label><select data-uno-target>'+targets+'</select></div><div class="uno-footer"><span>'+(owner?'You host this UNO table':'Hosted by '+esc(g.players.find(p=>p.id===g.hostId)?.name||'player'))+'</span><span>30-second turns · max 15 cards</span></div></div>';
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function load(){if(timer)return;timer=setInterval(()=>{if(window.ChatUno?.onTick)window.ChatUno.onTick()},500)}
function stop(){if(timer)clearInterval(timer);timer=null}
window.ChatUno={start,act,tick,render,load,stop,drawOneFor};
})();