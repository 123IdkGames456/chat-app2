(()=>{
'use strict';
const BASE_COLORS=['red','yellow','green','blue'];
const EXTRA_COLORS=['purple','orange','pink','cyan'];
let COLORS=BASE_COLORS.slice();
const COLOR_HEX={red:'#ee4b59',yellow:'#f2c94c',green:'#27b47d',blue:'#438cf2',purple:'#a66bdf',orange:'#f28b35',pink:'#ed78b5',cyan:'#38c8d8'};
const LABEL={skip:'Skip next player',reverse:'Reverse direction',draw2:'Next player draws 2',wild:'Choose a color',draw4:'Choose a color + draw 4',swap:'Switch hands with a player',shuffle:'Shuffle all hands',recycle:'Recycle your hand',extra:'Play another card',plusone:'Everyone draws 1',negative:'Toggle negative mode'};
const SYMBOL={skip:'⊘',reverse:'↻',draw2:'+2',wild:'✦',draw4:'+4',swap:'⇄',shuffle:'⤨',recycle:'♻',extra:'⚡',plusone:'+1',negative:'±'};
let timer=null,pendingWildCardId=null;
const uid=()=>Math.random().toString(36).slice(2)+Date.now().toString(36);
const pickShuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function makeDeck(playerCount=2,packs={}){
 COLORS=BASE_COLORS.concat(packs.extraColors?EXTRA_COLORS:[]);
 const d=[];
 for(const c of COLORS){
  d.push({id:uid(),c,v:'0'});
  for(let n=1;n<=9;n++)for(let k=0;k<2;k++)d.push({id:uid(),c,v:String(n)});
  for(const v of ['skip','reverse','draw2'])for(let k=0;k<2;k++)d.push({id:uid(),c,v});
  d.push({id:uid(),c,v:'recycle'},{id:uid(),c,v:'extra'});
 }
 for(let i=0;i<4;i++)d.push({id:uid(),c:'wild',v:'wild'});
 for(let i=0;i<4;i++)d.push({id:uid(),c:'wild',v:'draw4'});
 for(let i=0;i<4;i++)d.push({id:uid(),c:'wild',v:'swap'});
 for(let i=0;i<3;i++)d.push({id:uid(),c:'wild',v:'shuffle'});
 if(packs.negative)d.push({id:uid(),c:'special',v:'negative'});
 if(packs.plusOneAll)d.push({id:uid(),c:'wild',v:'plusone'});
 const repeatable=d.filter(c=>!['negative','plusone'].includes(c.v));
 while(d.length<playerCount*7+35)d.push(...repeatable.map(c=>({...c,id:uid()})));
 return pickShuffle(d);
}
function recycle(u){
 if(u.deck.length)return true;
 if(u.discard.length<=1)return false;
 const top=u.discard.pop();
 u.deck=pickShuffle(u.discard.splice(0));
 u.discard=[top];
 return u.deck.length>0;
}
function ensureCoverage(u,pid){
 const h=u.hands[pid];
 for(const c of COLORS){
  if(h.some(x=>x.c===c))continue;
  const ix=h.findIndex(x=>x.c==='wild'||h.filter(y=>y.c===x.c).length>1);
  const di=u.deck.findIndex(x=>x.c===c);
  if(ix>=0&&di>=0){const old=h[ix];h[ix]=u.deck.splice(di,1)[0];u.deck.push(old)}
 }
}
function drawOneFor(u,pid,count=1){
 const hand=u.hands[pid];let got=0;
 while(got<count&&hand.length<15){
  if(!recycle(u))break;
  const missing=COLORS.filter(c=>!hand.some(x=>x.c===c));
  let ix=hand.length>=14&&missing.length?u.deck.findIndex(x=>x.c===missing[0]):0;
  if(ix<0)ix=0;
  const drawn=u.deck.splice(ix,1)[0];got++;
  if(drawn.v==='negative'){
   u.negativeMode=!u.negativeMode;
   u.notice=u.negativeMode?'NEGATIVE MODE activated! Every special card has an evil effect.':'Normal mode restored! Card effects are back to normal.';
   u.lastAction=u.notice;
  }else hand.push(drawn);
  if(hand.length===15)ensureCoverage(u,pid);
 }
 return got;
}
function top(u){return u.discard[u.discard.length-1]}
function canPlay(card,u){return !!card&&(card.c==='wild'||card.c===u.color||card.v===top(u)?.v)}
function next(u,steps=1){
 const n=u.playerIds.length;u.turn=(u.turn+u.direction*steps+n*steps)%n;
 u.deadline=Date.now()+30000;u.drawn=null;
}
function setWinner(g,pid){
 const p=g.players.find(x=>x.id===pid);g.status='finished';g.announcement=(p?.name||'Player')+' won UNO!';g.uno.winner=pid;g.uno.pendingUno=null;
}
function start(g){
 const packs=g.unoPacks||{};COLORS=BASE_COLORS.concat(packs.extraColors?EXTRA_COLORS:[]);
 const deck=makeDeck(g.players.length,packs),hands={};
 g.players.forEach(p=>hands[p.id]=deck.splice(0,7));
 let first=deck.shift();
 while(first&&(first.c==='wild'||first.v==='negative'||['skip','reverse','draw2'].includes(first.v))){deck.push(first);first=deck.shift()}
 g.uno={
  deck,discard:[first],hands,playerIds:g.players.map(p=>p.id),turn:0,direction:1,color:first.c,
  deadline:Date.now()+30000,drawn:null,extraTurn:false,negativeMode:false,notice:'Game started. Match the top card by color, number or symbol.',
  lastAction:'The game has started.',winner:null,unoCalled:{},pendingUno:null
 };
 pendingWildCardId=null;
}
function swapHands(u,pid,target){
 if(!u.hands[target]||target===pid)return false;
 [u.hands[pid],u.hands[target]]=[u.hands[target],u.hands[pid]];
 if(u.hands[pid].length===15)ensureCoverage(u,pid);if(u.hands[target].length===15)ensureCoverage(u,target);return true;
}
function shuffleHands(u){
 const all=pickShuffle(u.playerIds.flatMap(id=>u.hands[id]));
 const each=Math.floor(all.length/u.playerIds.length),extra=all.length%u.playerIds.length;let at=0;
 u.playerIds.forEach((id,i)=>{const n=each+(i<extra?1:0);u.hands[id]=all.slice(at,at+n);at+=n;if(u.hands[id].length===15)ensureCoverage(u,id)});
}
function finishIfEmpty(g,pid){
 if(g.uno.hands[pid]?.length===0){setWinner(g,pid);return true}return false;
}
function act(g,pid,a){
 const u=g.uno;if(!u||g.status!=='playing'||!a)return false;
 const hand=u.hands[pid];if(!hand)return false;
 if(g.players[u.turn]?.id!==pid)return false;
 if(a.type==='draw'){
  if(u.drawn||hand.length>=15)return false;
  const before=hand.length,oldMode=u.negativeMode;const got=drawOneFor(u,pid,1);
  u.drawn=got?(hand.length>before?hand[hand.length-1].id:'none'):'none';
  u.notice=oldMode!==u.negativeMode?(u.negativeMode?'NEGATIVE MODE activated! Card effects have turned evil.':'Normal mode restored! Card effects are normal again.'):got?'Drew one card. You may play that card if it matches, or end your turn.':'The hand limit is 15 cards or the draw pile is empty.';
  u.deadline=Date.now()+30000;return true;
 }
 if(a.type==='pass'){
  if(!u.drawn&&hand.length<15)return false;
  u.extraTurn=false;
  u.lastAction=(g.players.find(p=>p.id===pid)?.name||'Player')+' ended the turn after drawing.';
  next(u);return true;
 }
 if(a.type!=='play')return false;
 const i=hand.findIndex(c=>c.id===a.cardId);if(i<0)return false;
 const card=hand[i];
 if(u.drawn&&u.drawn!=='none'&&u.drawn!==card.id)return false;
 if(!canPlay(card,u))return false;
 if(card.c==='wild'){
  if(!COLORS.includes(a.color))return false;
  if(card.v==='swap'&&(!a.target||a.target===pid||!u.hands[a.target]))return false;
 }else if(a.color!==undefined&&a.color!==null)return false;
 const oldColor=u.color;
 const bonusTurn=!!u.extraTurn;u.extraTurn=false;
 const name=g.players.find(p=>p.id===pid)?.name||'Player';
 const beforeCounts=Object.fromEntries(g.players.map(p=>[p.id,u.hands[p.id]?.length||0]));
 hand.splice(i,1);u.discard.push(card);u.color=card.c==='wild'?a.color:card.c;
 u.drawn=null;u.lastAction=name+' played '+(LABEL[card.v]||card.v)+'.';
 if(card.v==='swap'){
  swapHands(u,pid,a.target);
  if(u.negativeMode)drawOneFor(u,a.target,2);
  u.notice=name+' swapped their entire hand pile with '+(g.players.find(p=>p.id===a.target)?.name||'a player')+'.'+(u.negativeMode?' Negative mode gives them two extra cards.':'');
 }else if(card.v==='shuffle'){
  shuffleHands(u);if(u.negativeMode)drawOneFor(u,pid,2);u.notice='Shuffle Hands! Every hand was collected, shuffled and dealt again.'+(u.negativeMode?' You also receive two extra cards.':'');
 }
 if(card.v==='skip'&&u.negativeMode){u.deadline=Date.now()+30000;u.drawn=null;u.notice='NEGATIVE SKIP! Everyone else is skipped. You play again.';}
 else if(card.v==='skip')next(u,2);
 else if(card.v==='reverse'){u.direction*=-1;next(u,u.negativeMode?2:(g.players.length===2?2:1));if(u.negativeMode)u.notice='NEGATIVE REVERSE! Direction reversed and the next player is skipped.';}
 else if(card.v==='draw2'){
  const targetIndex=(u.turn+u.direction+g.players.length)%g.players.length,target=g.players[targetIndex];
  const penalty=u.negativeMode?4:2;const got=drawOneFor(u,target.id,penalty);u.notice=(target.name||'Player')+' drew '+got+' cards and was skipped.'+(u.negativeMode?' NEGATIVE MODE changed +2 into +4.':'');
  next(u,2);
 }else if(card.v==='draw4'){
  const playerCount=u.playerIds.length;
  const targetIndex=(u.turn+u.direction+playerCount)%playerCount;
  const targetId=u.playerIds[targetIndex];
  const target=g.players.find(p=>p.id===targetId);
  let got=0;
  const penalty=u.negativeMode?6:4;
  while(got<penalty&&u.hands[targetId]&&u.hands[targetId].length<15){
   const drawn=drawOneFor(u,targetId,1);
   if(!drawn)break;
   got+=drawn;
  }
  const blocked=penalty-got;
  u.notice=(target?.name||'Next player')+' automatically accepted +'+penalty+' and drew '+got+' card'+(got===1?'':'s')+'. Their turn is skipped.';
  if(blocked)u.notice+=' '+blocked+' card'+(blocked===1?' was':'s were')+' not drawn because of the 15-card limit or an empty deck.';
  u.lastAction=name+' played Wild Draw Four. '+u.notice;
  u.turn=(targetIndex+u.direction+playerCount)%playerCount;
  u.deadline=Date.now()+30000;
  u.drawn=null;
 }else if(card.v==='wild'&&u.negativeMode){
  const targetIndex=(u.turn+u.direction+g.players.length)%g.players.length,target=g.players[targetIndex];
  const got=drawOneFor(u,target.id,2);u.notice='NEGATIVE WILD! '+(target.name||'Next player')+' draws '+got+' cards and is skipped.';next(u,2);
 }else if(card.v==='plusone'){
  let total=0;for(const playerId of u.playerIds)total+=drawOneFor(u,playerId,u.negativeMode?2:1);
  u.notice='EVERYONE DRAWS +1! '+total+' card'+(total===1?'':'s')+' distributed around the table.';
  if(!bonusTurn)next(u);else{u.deadline=Date.now()+30000;u.drawn=null;}
 }else if(card.v==='recycle'){
  const count=hand.length;
  u.deck.push(...hand.splice(0));
  const got=drawOneFor(u,pid,count+(u.negativeMode?2:0));
  u.notice=name+' recycled '+count+' card'+(count===1?'':'s')+' and drew '+got+' new card'+(got===1?'':'s')+'.'+(u.negativeMode?' Negative mode adds two extra cards.':'');
  if(!bonusTurn)next(u);else u.deadline=Date.now()+30000;
 }else if(card.v==='extra'){
  u.extraTurn=true;
  u.notice=name+' played Extra Turn and may immediately play one more card.'+(u.negativeMode?' Negative mode also skips the next player.':'');
  if(u.negativeMode){u.notice+=' The next player is skipped, and you keep your extra turn.';next(u,2);}
  else{u.deadline=Date.now()+30000;u.drawn=null;}
 }else if(!bonusTurn)next(u);else{u.deadline=Date.now()+30000;u.drawn=null;}
 if(hand.length===0&&card.v!=='swap'&&card.v!=='shuffle')setWinner(g,pid);
 else if(card.v==='swap'||card.v==='shuffle')finishIfEmpty(g,pid);
 if(g.status!=='finished'){
  const newlyUno=g.players.filter(p=>u.hands[p.id]?.length===1&&beforeCounts[p.id]!==1);
  if(newlyUno.length){u.notice=newlyUno.map(p=>(p.name||'Player')+' says UNO!').join(' ');u.lastAction=u.notice;}
 }
 return true;
}
function tick(g,onChange){
 const u=g.uno;if(!u||g.status!=='playing'||Date.now()<u.deadline)return;
 const p=g.players[u.turn];if(!p)return;
 if(u.pendingUno)u.pendingUno=null;
 u.extraTurn=false;
 const got=u.hands[p.id].length<15?drawOneFor(u,p.id,1):0;
 u.notice=(p.name||'Player')+' ran out of time. '+(got?'Drew one card and was skipped.':'Was skipped at the 15-card limit.');
 u.lastAction=u.notice;next(u);onChange();
}
function cardHTML(c,small=false){
 const wild=c.c==='wild',label=LABEL[c.v]||c.v,symbol=SYMBOL[c.v]||c.v;
 return '<div class="uno-card '+(wild?'wild':'')+' card-'+esc(c.v)+' '+(small?'small':'')+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" style="--card-color:'+(COLOR_HEX[c.c]||'#252535')+'"><span class="card-corner">'+symbol+'</span><b>'+(wild?'✦':symbol)+'</b><span class="card-corner bottom">'+symbol+'</span><em class="uno-card-name">'+esc(c.v==='draw4'?'DRAW FOUR':c.v==='extra'?'EXTRA TURN':c.v==='recycle'?'RECYCLE':label.toUpperCase())+'</em></div>';
}
function backs(count){
 const n=Math.min(3,count);
 return '<div class="uno-mini-backs">'+Array.from({length:n},(_,i)=>'<i style="--i:'+i+'"></i>').join('')+'</div>';
}
function render(g,me,owner){
 const u=g.uno;
 const packSettings=g.unoPacks||{};
 const packRows=[['negative','Negative Pack','One Negative card. Drawing it switches the whole table between Normal and Negative mode.'],['extraColors','Four New Colors','Adds purple, orange, pink and cyan cards, including number and action cards.'],['plusOneAll','Everyone +1','Adds exactly one Everyone +1 card. Playing it makes every player, including you, draw one card.']];
 const packMenu='<details class="uno-menu"><summary>⚙ CARD PACKAGES <span>View enabled packs and host settings</span></summary><div class="uno-menu-content"><p class="uno-menu-note">'+(g.status==='playing'?'Package settings are locked for this game.':'Only the host can change packages before the game starts.')+'</p>'+packRows.map(([key,name,desc])=>'<div class="uno-pack-row"><div><b>'+name+'</b><p>'+desc+'</p></div><button class="uno-pack-toggle '+(packSettings[key]?'on':'')+'" data-uno-pack="'+key+'" '+(!owner||g.status!=='waiting'?'disabled':'')+'>'+(packSettings[key]?'ON':'OFF')+'</button></div>').join('')+'</div></details>';
 const guideGroups=[
 {title:'NORMAL UNO — STANDARD CARDS',items:[
 ['Number cards 0–9','Each color has number cards. Play when the color or number matches the current card. Number cards have no extra effect.'],
 ['Skip','The next player loses their turn.'],
 ['Reverse','Changes the direction of play. With two players, it acts like Skip.'],
 ['Draw Two (+2)','The next player draws 2 cards and loses their turn.'],
 ['Wild','Choose the next color. No penalty is added.'],
 ['Wild Draw Four (+4)','Choose the next color. The next player automatically draws 4 cards and loses their turn.'],
 ['Recycle','Put the rest of your hand at the bottom of the draw pile, then draw the same number of new cards.'],
 ['Extra Turn','You may immediately play one more card before your turn moves on.'],
 ['Switch Hands','Choose a color and a player. Exchange your entire hands.'],
 ['Shuffle Hands','Choose a color. All players’ hands are collected, shuffled and dealt out again.']
 ]},
 {title:'NEGATIVE MODE — NEGATIVE PACK',items:[
 ['Number cards 0–9','Numbers keep their normal matching rules. Their color and number do not change.'],
 ['Negative Skip','Skips every other player and gives the person who played it another turn.'],
 ['Negative Reverse','Reverses direction and skips the next player.'],
 ['Negative Draw Two','Becomes +4. The next player draws 4 cards and loses their turn.'],
 ['Negative Wild','The next player draws 2 cards and is skipped; the chosen color still changes.'],
 ['Negative Wild Draw Four','Becomes +6. The next player draws 6 cards and is skipped.'],
 ['Negative Switch Hands','After swapping hands, the player who receives the swapped hand draws 2 extra cards.'],
 ['Negative Shuffle Hands','After all hands are shuffled and dealt again, the player who played it draws 2 extra cards.'],
 ['Negative Recycle','Recycle your hand, then draw 2 extra cards in addition to the normal replacement draw.'],
 ['Negative Extra Turn','You keep your extra turn, but the next player is skipped.'],
 ['Negative Everyone +1','Every player draws 2 cards instead of 1.'],
 ['Negative Card','There is exactly one. When drawn, it toggles the entire game between Normal and Negative mode.']
 ]},
 {title:'FOUR NEW COLORS PACK',items:[
 ['Purple cards','Adds purple number cards 0–9, Skip, Reverse, Draw Two, Recycle and Extra Turn. Negative mode changes their action effects exactly like the matching standard cards.'],
 ['Orange cards','Adds orange number cards 0–9, Skip, Reverse, Draw Two, Recycle and Extra Turn. Negative mode changes their action effects exactly like the matching standard cards.'],
 ['Pink cards','Adds pink number cards 0–9, Skip, Reverse, Draw Two, Recycle and Extra Turn. Negative mode changes their action effects exactly like the matching standard cards.'],
 ['Cyan cards','Adds cyan number cards 0–9, Skip, Reverse, Draw Two, Recycle and Extra Turn. Negative mode changes their action effects exactly like the matching standard cards.']
 ]},
 {title:'EVERYONE +1 PACK',items:[
 ['Everyone +1','There is exactly one card. When played, every player including the person who played it draws 1 card. In Negative mode, everyone draws 2 instead.']
 ]}
 ];
 const cardGuide='<details class="uno-menu"><summary>📖 UNO CARD GUIDE <span>Every card and its effects</span></summary><div class="uno-menu-content">'+guideGroups.map(group=>'<section class="uno-guide-group"><h4>'+group.title+'</h4><div class="uno-guide-grid">'+group.items.map(([name,desc])=>'<article class="uno-guide-card"><div><b>'+name+'</b><p>'+desc+'</p></div></article>').join('')+'</div></section>').join('')+'<p class="uno-guide-rule">Global rules: maximum 15 cards per player · one card per turn · one draw per turn · drawing a card ends your draw option for that turn · +4 and +6 are automatic and cannot be challenged.</p></div></details>';
 if(!u){
  const joined=g.players.some(p=>p.id===me),full=g.players.length>=g.maxPlayers;
  return '<section class="uno-app"><header class="uno-header"><div><span class="uno-overline">CHATAPP2 ARCADE / CARD GAME</span><h2>UNO</h2><p>One card at a time. Last card wins.</p></div><div class="uno-header-count">'+g.players.length+' <small>/ '+g.maxPlayers+' PLAYERS</small></div></header><section class="uno-lobby"><div class="uno-lobby-icon">UNO</div><h3>'+(owner?'Your table is ready':'UNO table lobby')+'</h3><p>'+(owner?(full?'All seats are filled. Start the game when ready.':'Waiting for '+(g.maxPlayers-g.players.length)+' more players to join.'):'Join the table or watch when the game starts.')+'</p><div class="uno-lobby-players">'+g.players.map(p=>'<div class="uno-lobby-player"><span>'+esc((p.name||'?').slice(0,1).toUpperCase())+'</span><b>'+esc(p.name)+'</b>'+(p.id===g.hostId?'<small>HOST</small>':'')+'</div>').join('')+'</div>'+'<div class="uno-lobby-menus">'+packMenu+cardGuide+'</div><div class="uno-lobby-actions">'+(!joined&&!full?'<button class="uno-btn primary" id="gameJoin">Join game</button>':'')+(owner?'<button class="uno-btn primary" id="gameStart" '+(!full?'disabled':'')+'>Start UNO</button><button class="uno-btn quiet" id="gameQuit">Close table</button>':'')+'</div></section></section>';
 }
 COLORS=BASE_COLORS.concat(g.unoPacks?.extraColors?EXTRA_COLORS:[]);
 const myIndex=g.players.findIndex(p=>p.id===me);
 const active=g.players[u.turn],myTurn=active?.id===me&&g.status==='playing';
 const hand=u.hands[me]||[],remain=Math.max(0,Math.ceil((u.deadline-Date.now())/1000));
 const opponents=[];
 if(myIndex>=0){for(let k=1;k<g.players.length;k++){const ix=(myIndex+u.direction*k+g.players.length*k)%g.players.length;opponents.push(g.players[ix])}}
 else {for(let k=0;k<g.players.length;k++){const ix=(u.turn+u.direction*k+g.players.length*k)%g.players.length;opponents.push(g.players[ix])}}
 const seats=opponents.map(p=>{
  const activeSeat=p.id===active?.id;
  return '<div class="uno-seat '+(activeSeat?'active':'')+'"><div class="uno-seat-person"><span class="uno-avatar">'+esc((p.name||'?').slice(0,1).toUpperCase())+'</span><div class="uno-seat-name"><b>'+esc(p.name)+'</b><small>'+(activeSeat?'PLAYING NOW':'OPPONENT')+'</small></div></div>'+backs(u.hands[p.id]?.length||0)+'<span class="uno-seat-count">'+(u.hands[p.id]?.length||0)+' cards</span></div>';
 }).join('');
 const cards=hand.map(c=>{
  const playable=myTurn&&canPlay(c,u)&&(!u.drawn||u.drawn==='none'||u.drawn===c.id)&&true;
  return '<button class="uno-card-button '+(playable?'playable':'')+'" data-uno-play="'+c.id+'" '+(!playable?'disabled':'')+' aria-label="Play '+(LABEL[c.v]||c.v)+'">'+cardHTML(c)+'</button>';
 }).join('');
 const targetOptions=g.players.filter(p=>p.id!==me).map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('');
 const cardBack='<div class="uno-deck-back"><span>UNO</span></div>';
 const myTurnLabel=g.status==='finished'?'GAME OVER':myTurn?'YOUR TURN':(active?.name||'')+'’S TURN';
 const modeChip=u.negativeMode?'<span class="uno-mode-chip negative">☠ NEGATIVE MODE</span>':'<span class="uno-mode-chip">NORMAL MODE</span>';
 const center='<div class="uno-center"><div class="uno-deck-area"><span class="uno-small-label">DRAW PILE</span><button class="uno-deck-button" data-uno-draw '+(!myTurn||u.drawn||hand.length>=15?'disabled':'')+'>'+cardBack+'<small>'+u.deck.length+' left</small></button></div><div class="uno-discard-area"><span class="uno-small-label">CURRENT CARD</span>'+cardHTML(top(u))+'<span class="uno-active-color '+u.color+'"><i></i>'+u.color.toUpperCase()+'</span></div><div class="uno-turn-info">'+modeChip+'<div class="uno-direction">'+(u.direction===1?'↻':'↺')+'</div><strong>'+myTurnLabel+'</strong><span class="uno-clock '+(remain<=8?'urgent':'')+'">'+remain+'s</span><div class="uno-turn-hint"><b>WHAT HAPPENED?</b><span>'+esc(u.notice||'Match the color, number or symbol.')+'</span></div></div></div>';
 const special='';
 const catchUI='';
 const actionLog='<div class="uno-activity"><span class="activity-dot"></span>'+esc(u.lastAction||'Game is live')+'</div>';
 const pendingCard=hand.find(c=>c.id===pendingWildCardId);
 const wildHelp=pendingCard?.v==='draw4'?'WILD DRAW FOUR · Choose the next color. The next player automatically draws 4 cards and loses their turn.':pendingCard?.v==='swap'?'SWITCH HANDS · Choose the next color, then choose a player. You exchange your entire hand with theirs.':pendingCard?.v==='shuffle'?'SHUFFLE HANDS · Choose the next color. Every player’s hand is collected, shuffled and dealt out again.': 'WILD · Choose the next color. No cards are drawn and no turn is skipped.';
 const wildOverlay=pendingWildCardId?'<div class="uno-color-overlay"><div class="uno-color-dialog"><span class="uno-overline">COLOR-CHANGING CARD</span><h3>Choose the next color</h3><div class="uno-wild-explain">'+esc(wildHelp)+'</div><div class="uno-color-options">'+COLORS.map(c=>'<button class="uno-color-choice '+c+'" style="--choice-color:'+COLOR_HEX[c]+'" data-uno-color="'+c+'"><i></i>'+c.toUpperCase()+'</button>').join('')+'</div><label class="uno-swap-choice" '+(pendingCard?.v==='swap'?'':'hidden')+'>Choose who receives your hand<select data-uno-target>'+targetOptions+'</select></label><button class="uno-btn quiet" data-uno-cancel-color>Cancel</button></div></div>':'';
 
 const canEndTurn=myTurn&&(!!u.drawn||hand.length>=15);
 const winnerNotice=g.status==='finished'?'<div class="uno-winner-banner">🏆 '+esc(g.announcement||'Game over')+'</div>':'';
 return '<section class="uno-app"><header class="uno-header"><div><span class="uno-overline">CHATAPP2 ARCADE / CARD GAME</span><h2>UNO</h2><p>Play one card, draw one card, outsmart the table.</p></div><div class="uno-header-right"><div class="uno-header-count">'+g.players.length+' <small>PLAYERS</small></div><button class="uno-btn quiet uno-fullscreen" type="button" data-uno-fullscreen title="Toggle fullscreen" aria-label="Toggle fullscreen">⛶ <span>Fullscreen</span></button><div class="uno-turn-clock '+(remain<=8?'urgent':'')+'"><b>'+remain+'</b><small>SECONDS</small></div>'+(owner?'<button class="uno-btn quiet" id="gameQuit">Close</button>':'')+'</div></header><div class="uno-live-menus">'+packMenu+cardGuide+'</div><div class="uno-board"><div class="uno-board-caption"><span>YOUR VIEW</span><span>Turn direction '+(u.direction===1?'clockwise':'counter-clockwise')+'</span></div><div class="uno-opponents">'+seats+'</div>'+center+'<div class="uno-local-seat"><div class="uno-local-user"><span class="uno-avatar local">'+esc((g.players.find(p=>p.id===me)?.name||'You').slice(0,1).toUpperCase())+'</span><div><b>'+(g.players.find(p=>p.id===me)?.name==='You'?'You':esc(g.players.find(p=>p.id===me)?.name||'You'))+'</b><small>YOUR HAND · '+hand.length+'/15</small></div>'+(canEndTurn?'<button class="uno-btn quiet" data-uno-pass>End turn</button>':'')+'</div><div class="uno-hand">'+cards+'</div><div class="uno-hand-footer"><span>'+(myTurn?'Your turn: play one matching card or draw exactly one.':'Waiting for '+esc(active?.name||'the next player'))+'</span><span>'+hand.length+' cards</span></div></div></div>'+winnerNotice+special+catchUI+actionLog+'<div class="uno-footer"><span>Maximum 15 cards · 30-second turns · no stacking</span><span>'+(owner?'You host this game':'Host: '+esc(g.players.find(p=>p.id===g.hostId)?.name||'Player'))+'</span></div>'+wildOverlay+'</section>';
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function selectCard(g,pid,cardId){
 const hand=g?.uno?.hands?.[pid],c=hand?.find(x=>x.id===cardId);
 if(!c||g.players[g.uno.turn]?.id!==pid||!canPlay(c,g.uno)||(g.uno.drawn&&g.uno.drawn!=='none'&&g.uno.drawn!==cardId))return false;
 if(c.c!=='wild')return false;
 pendingWildCardId=cardId;return true;
}
function pendingPlay(){return pendingWildCardId}
function clearPendingPlay(){pendingWildCardId=null}
function load(){if(timer)return;timer=setInterval(()=>{if(window.ChatUno?.onTick)window.ChatUno.onTick()},400)}
function stop(){if(timer)clearInterval(timer);timer=null;pendingWildCardId=null}
window.ChatUno={start,act,tick,render,load,stop,drawOneFor,selectCard,pendingPlay,clearPendingPlay,canPlay};
})();