// 이야기 인트로 (story.html): 막차를 놓친 밤 → 서울의 밤 → 다른 대도시 → 호박마차 → 우주(index.html)
// 1막의 그림과 움직임은 팀이 만든 story_standalone.html(막차를 놓친 밤, 2026-12-14)을 옮긴 것이다. 320x180 도트 캔버스.
// 이야기는 가상 상황이고, 막차 시각은 서울대입구역 2호선 평일 마지막 열차(00:48 신도림행, data/out/last_trains.json)로 맞췄다.
// 2막 숫자: docs/analysis-compare.md · docs/analysis-regional.md (전체 역 기준). 3막 숫자: docs/presenter-notes.md (도심 출발 기준, 지하철+버스).
// ?s=1~4 막 바로 열기 · ?t=초 멈춘 화면 (확인용) · Space/→ 다음 · ← 이전 · Esc 이야기 건너뛰기
(() => {
'use strict';
const W=320,H=180;
const cv=document.getElementById('px'),ctx=cv.getContext('2d');ctx.imageSmoothingEnabled=false;
const Q=new URLSearchParams(location.search);
const charIdx=2;   // 파란 목도리
const IMG={};
const names=['bg1_sky','bg1_far','bg1_main','bg2_stairs','bg3_back','bg3_front','train','icons','character_sheet'];
const FRAMES={idle:[0,1],run:[2,3,4,5],cry:[6,7],think:[8,9],surprise:[10],slump:[11]};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)), lerp=(a,b,t)=>a+(b-a)*t, ease=t=>t*t*(3-2*t);
const R=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),w,h)};
const TC={};
function glyphs(str,col,sz=9){ // 안티앨리어싱 제거: 알파 임계값으로 1비트 비트맵화 → 픽셀 선명
  const k=str+'|'+col+'|'+sz; if(TC[k]) return TC[k];
  const m=document.createElement('canvas').getContext('2d'); m.font=sz+'px Galmuri'+sz; const w=Math.ceil(m.measureText(str).width)+2, h=sz+4;
  const c=document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d',{willReadFrequently:true});
  g.font=sz+'px Galmuri'+sz; g.textBaseline='top'; g.fillStyle='#fff'; g.fillText(str,0,1);
  const d=g.getImageData(0,0,w,h); const rgb=[parseInt(col.slice(1,3),16),parseInt(col.slice(3,5),16),parseInt(col.slice(5,7),16)];
  for(let i=0;i<d.data.length;i+=4){ const on=d.data[i+3]>=120; d.data[i]=rgb[0];d.data[i+1]=rgb[1];d.data[i+2]=rgb[2];d.data[i+3]=on?255:0; }
  g.putImageData(d,0,0); return TC[k]={c,w:w-2};
}
function T(s,x,y,col,al='left',sh=null,sz=9){
  const gl=glyphs(s,col,sz); let w=gl.w; x=al==='center'?x-Math.floor(w/2):al==='right'?x-w:x; x=Math.round(x); y=Math.round(y);
  if(sh){const g2=glyphs(s,sh,sz); ctx.drawImage(g2.c,x+1,y); ctx.drawImage(g2.c,x+1,y+1); ctx.drawImage(g2.c,x,y+1);}
  ctx.drawImage(gl.c,x,y);
}
/* ---------- 타임라인 ---------- */
const STREET_DOOR=104, STAIR_X=488, GROUND=152, SIGN_X=462;
/* 캐릭터 상태: {x,y,pose,dir,fi,vis} (발 기준 좌표) */
function charState(t){
  // ---- beat1: 거리 ----
  if(t<9.4){
    const t0=0.4, tr=7.3;
    if(t<t0) return {vis:false};
    const acc=ease(clamp((t-t0)/0.7)); const v=60;
    let x;
    if(t<tr) x=STREET_DOOR+ (t-t0)*v*(0.5+0.5*acc) - (1-acc)*0;   // 가속
    else x=null;
    const xr=tt=>STREET_DOOR+(Math.min(tt,6.2)-t0)*v*(0.5+0.5*ease(clamp((tt-t0)/0.7)));
    const stopX=xr(6.2);
    if(t<6.2) return {x:xr(t),y:GROUND,pose:'run',dir:1,fi:Math.floor(t*11)%4,vis:true,dust:true};
    if(t<7.5) return {x:stopX,y:GROUND,pose:'surprise',dir:1,vis:true,mark:true,stop:true};
    // 다시 달려 계단으로
    const tt=t-7.5; const x2=stopX+ tt*tt*0+ tt*86;
    const y=x2>STAIR_X? GROUND+(x2-STAIR_X)*4/7:GROUND;
    return {x:x2,y,pose:'run',dir:1,fi:Math.floor(t*12)%4,vis:true,dust:true,clipPit:true};
  }
  // ---- beat2: 계단 ----
  if(t<15){
    const tt=t-9.4+0.0; const x=-6+tt*66;
    const y=92+(x-14)*4/11;
    return {x,y,pose:'run',dir:1,fi:Math.floor(t*12)%4,vis:true,stairs:true};
  }
  // ---- beat3: 승강장 ----
  if(t<22){
    const tt=t-15; const x0=-14, v=92;
    const xr=Math.min(x0+tt*v,222-10);
    const arrive=(222-10-x0)/v;
    if(tt<arrive) return {x:xr,y:162,pose:'run',dir:1,fi:Math.floor(t*12)%4,vis:true,dust:true};
    const ta=tt-arrive;
    if(ta<1.7) return {x:xr,y:162,pose:'surprise',dir:1,vis:true,mark:true};
    return {x:xr,y:162,pose:'slump',dir:1,vis:true};
  }
  // ---- beat4 ----
  const x=212, tt=t-22;
  if(tt<0.5) return {x,y:162,pose:'slump',dir:1,vis:true};
  if(tt<4.2) return {x,y:162,pose:'cry',dir:1,fi:Math.floor(t*4)%2,vis:true,tears:true};
  return {x,y:162,pose:'think',dir:1,fi:Math.floor(t*2)%2,vis:true,think:true};
}
/* ---------- 그리기 ---------- */
function drawChar(S,t,getS=charState){
  if(!S.vis) return;
  const sh=IMG.character_sheet; const fr=FRAMES[S.pose]; const f=fr[(S.fi||0)%fr.length];
  let x=Math.round(S.x), y=Math.round(S.y);
  // 먼지
  if(S.dust){ for(let k=1;k<=4;k++){const s2=getS(t-k*0.11); if(!s2.vis||s2.pose!=='run')continue;
      const a=1-k/5; ctx.globalAlpha=0.55*a; R(Math.round(s2.x)-9-k*0,Math.round(s2.y)-2-(k>2?1:0),k>2?1:2,k>2?1:2,'#cfd6ff'); ctx.globalAlpha=1;}}
  // 그림자
  ctx.globalAlpha=.45; R(x-8,y-1,16,2,'#05070f'); R(x-6,y-2,12,1,'#05070f'); ctx.globalAlpha=1;
  let bob=(S.pose==='run'&&(S.fi%2))?-1:0;
  ctx.save(); ctx.translate(x,y+bob);
  if(S.dir<0){ctx.scale(-1,1)}
  ctx.drawImage(sh,f*24,charIdx*32,24,32,-12,-32,24,32);
  ctx.restore();
  // 느낌표
  if(S.mark){ const b=Math.floor(t*6)%2; const bx=x-3, by=y-50-b;
    R(bx-1,by-1,7,13,'#121733'); R(bx,by,5,11,'#f08a74'); R(bx+2,by+1,1,5,'#fff6d8'); R(bx+2,by+8,1,1,'#fff6d8'); R(bx-1,by+11,3,3,'#121733'); R(bx,by+11,2,2,'#f08a74'); }
  // 눈물
  if(S.tears){ for(let k=0;k<6;k++){ const ph=((t*3+k*0.37)%1); const side=k%2?1:-1;
      R(x+side*5+(k%3-1)*1-1, y-20+ph*16, 1, 2, '#8fd3ff'); } }
}
function drawBeat1(t){
  const S=charState(t); const camx=clamp((S.vis?S.x:STREET_DOOR)-112,0,320);
  ctx.drawImage(IMG.bg1_sky,0,0);
  // 별 반짝
  for(let i=0;i<6;i++){ if(Math.floor(t*2+i*3)%5===0){ R((i*53+17)%300,(i*29+7)%80,1,1,'#ffffff'); } }
  ctx.drawImage(IMG.bg1_far,-Math.round(camx*0.35),0);
  ctx.drawImage(IMG.bg1_main,-Math.round(camx),0);
  // 현관문 열림 + 빛
  const open = t>0.1&&t<1.4; if(open){ const wx=104-Math.round(camx); ctx.globalAlpha=.9; R(wx-9,114,18,38,'#fff1c8'); ctx.globalAlpha=.25; ctx.fillStyle='#ffe3a6'; for(let i=0;i<40;i+=2) ctx.fillRect(wx+8+i,152+Math.floor(i/3),40-i,1); ctx.globalAlpha=1; }
  // 2호선 표지 점멸
  if(t>5){ const on=Math.floor(t*3)%2; if(on){ ctx.globalAlpha=.18; R(470+26-Math.round(camx),12,100,32,'#8be0a8'); ctx.globalAlpha=1; } }
  if(S.vis){ const gs=tt=>{const q=charState(tt); return q.vis?Object.assign({},q,{x:q.x-camx}):q};
    drawChar(Object.assign({},S,{x:S.x-camx}),t,gs); }
}
function drawBeat2(t){
  const tt=t-9.4;
  ctx.drawImage(IMG.bg2_stairs,0,0);
  // 천장 조명 깜빡임 + 승강장 초록빛 맥동
  if(Math.floor(t*7)%23===0){ ctx.globalAlpha=.35; R(0,0,W,28,'#05070f'); ctx.globalAlpha=1; }
  const S=charState(t); drawChar(S,t);
  // 난간 앞쪽 레일 (캐릭터가 난간 뒤로 지나가게): 앞 레일 한 줄 다시 그림
  ctx.fillStyle='#e6ecfa'; for(let x=0;x<W;x++){ const y=Math.round(92+(x-14)*4/11-28+ 0); if(x>=14) ctx.fillRect(x,y,1,1); }
  // 비트 헤더 "달려!" 효과선
  if(tt<3.0){ ctx.globalAlpha=.5; for(let i=0;i<5;i++){ R((S.x-30-i*6+((t*90)|0)%12), S.y-24+i*5, 8, 1, '#cfd6ff'); } ctx.globalAlpha=1; }
}
const TRAIN_Y=36;
function trainOffset(t){ const d=t-17.9; return d<=0?0:0.5*120*d*d; }
function doorOpenAmt(t){ // 0 닫힘 ~ 1 열림
  if(t<15.9) return 1; if(t<17.3) return 1-ease((t-15.9)/1.4)*1; if(t<22.0) return 0; return 0; }
function drawPlatform(t,beat3){
  ctx.drawImage(IMG.bg3_back,0,0);
  const tx=trainOffset(t);
  if(tx<700){ ctx.save(); ctx.beginPath(); ctx.rect(0,0,W,H); ctx.clip(); ctx.drawImage(IMG.train,Math.round(tx)-320,TRAIN_Y); ctx.restore(); }
  const open=(beat3&&t<17.4)?(t<15.9?1:1-ease((t-15.9)/1.5)):(t<15?1:0);
  // 열차 문 안쪽 (열려 있을 때 밝은 실내가 보임)
  if(tx===0 && open>0.02){ for(const cx of [62,222]){ const w=Math.round(32*open); R(cx-w/2,TRAIN_Y+10,w,50,'#ffe9b0'); R(cx-w/2,TRAIN_Y+10,w,4,'#fffbe8'); if(w>6){R(cx-2,TRAIN_Y+30,4,26,'#c9915f')} } }
  ctx.drawImage(IMG.bg3_front,0,0);
  // 스크린도어 문짝
  const top=30,bot=138;
  for(const cx of [62,222]){
    const lw=Math.max(2,Math.round(17*(1-open)));
    for(const side of [-1,1]){
      const x0= side<0? cx-17 : cx+17-lw;
      ctx.globalAlpha=.55; R(x0,top+10,lw,bot-top-15,'#6f84c8'); ctx.globalAlpha=1;
      R(side<0?x0+lw-1:x0,top+10,1,bot-top-15,'#cfd6f0'); R(x0,top+10,lw,1,'#cfd6f0');
    }
    // 표시등
    let lc='#3ab56a'; if(beat3&&t>16.1&&t<17.5) lc=(Math.floor(t*6)%2)?'#f05a5a':'#601818'; else if(t>=17.5&&t<22) lc='#601818'; else if(!beat3) lc=t>=15?'#601818':'#3ab56a';
    R(cx-14,top+6,28,3,lc);
  }
  // 전광판
  let msg,col='#ffb347';
  if(t<17.9){ msg=(Math.floor(t*0.8)%2)?'막차 00:48':'막차 곧 출발'; }
  else if(t<21.2){ msg='막차 출발했습니다'; }
  else { msg='운행 종료'; col='#f05a5a'; }
  T(msg,252,14,col,'center',null,11);
}
function drawBeat3(t){
  drawPlatform(t,true); const S=charState(t); drawChar(S,t);
  // 열차 출발 시 바람 줄
  const tx=trainOffset(t); if(tx>10&&tx<500){ ctx.globalAlpha=.35; for(let i=0;i<7;i++){ R(((t*400+i*53)|0)%W, 50+i*13, 14, 1,'#cfd6ff'); } ctx.globalAlpha=1; }
}
function drawBubble(cx,by,iconIdx,label,sub,t){
  const w=88,h=60,x=Math.round(cx-w/2), y=Math.round(by-h);
  const bob=Math.round(Math.sin(t*3)*1);
  const yy=y+bob;
  // 꼬리 동그라미
  R(cx-9+4,yy+h+4,4,4,'#121733'); R(cx-8+4,yy+h+5,2,2,'#fff6d8');
  R(cx-6,yy+h-1,6,5,'#121733'); R(cx-5,yy+h,4,3,'#fff6d8');
  // 본체 (모서리 깎인 사각형)
  R(x+2,yy,w-4,h,'#121733'); R(x,yy+2,w,h-4,'#121733'); R(x+3,yy+1,w-6,h-2,'#fff6d8'); R(x+1,yy+3,w-2,h-6,'#fff6d8');
  ctx.drawImage(IMG.icons,iconIdx*32,0,32,32,x+28,yy+3,32,32);
  T(label,cx,yy+h-24,'#1f2a4d','center',null,11); T(sub,cx,yy+h-11,'#4a5a88','center');
}
const OPTS=[{i:0,l:'버스?',s:'어디서 타지'},{i:1,l:'택시?',s:'심야 할증'},{i:2,l:'찜질방?',s:'첫차까지'}];
function drawBeat4(t){
  drawPlatform(t,false); const S=charState(t); drawChar(S,t);
  const tt=t-22;
  if(S.pose==='cry'){ // 엉엉 텍스트
    const k=Math.floor(t*4)%2; T('엉엉',S.x-16-k,S.y-62+k,'#8fd3ff','center','#121733'); T('엉엉',S.x+20+k,S.y-56,'#8fd3ff','center','#121733'); }
  if(S.think){ const u=tt-4.2; const idx=Math.floor(Math.max(0,u-0.8)/2)%3; const o=OPTS[idx];
    // '...' 먼저
    if(u<0.8){ const n=1+Math.floor(u*4)%3; T('.'.repeat(n),S.x+14,S.y-48,'#cfd6ff','left','#121733'); }
    else drawBubble(S.x+8,S.y-38,o.i,o.l,o.s,t);
    // 고개 갸웃 느낌: 물음표 반짝
    if(Math.floor(t*2)%2) T('?',S.x-14,S.y-44,'#f6c27a','center','#121733');
  }
}

// ---------- 4막: 호박마차 ----------
const RIDE_END=14.2, CAM=150, CX=124;   // 거리 그림에서 보이는 자리, 마차가 서는 자리
const cart=(t)=>{   // 마차 자리 (바퀴 아래 기준)
  if(t<2) return null;
  if(t<4.6){ const u=1-Math.pow(1-(t-2)/2.6,3); return {x:lerp(360,CX,u),y:lerp(-10,152,u)-Math.sin(u*Math.PI)*14,roll:t*5,fly:true}; }
  if(t<8.8) return {x:CX,y:152+(t<4.9?-Math.round(Math.sin((t-4.6)/.3*Math.PI)*3):0),roll:4.6*5};
  const u=clamp((t-8.8)/5.2), e=u*u*(3-2*u); return {x:lerp(CX,160,ease(clamp(u*2))),y:lerp(152,112,e)+Math.sin(t*3)*2,roll:t*6,fly:true};
};
const camUp=(t)=>{ const u=clamp((t-9)/5); return u*u*330; };   // 위로 올라가는 화면
function riderState(t){
  const x=42;
  if(t<1.2) return {x,y:152,pose:'slump',dir:1,vis:true};
  if(t<2.6) return {x,y:152,pose:'cry',dir:1,fi:Math.floor(t*4)%2,vis:true,tears:true};
  if(t<5.6) return {x,y:152,pose:'surprise',dir:1,vis:true,mark:t<4};
  if(t<6.6) return {x:lerp(x,CX-10,(t-5.6)/1),y:152,pose:'run',dir:1,fi:Math.floor(t*12)%4,vis:true,dust:true};
  return {vis:false};
}
function drawRide(t){
  const up=Math.round(camUp(t));
  R(0,0,W,H,'#080a1c');
  if(up<H*2){ ctx.drawImage(IMG.bg1_sky,0,Math.round(up*0.5)); ctx.drawImage(IMG.bg1_far,-Math.round(CAM*0.35),up); ctx.drawImage(IMG.bg1_main,-CAM,up); }
  if(up>0){   // 거리 위로 이어지는 밤하늘: 올라갈수록 우주 색으로 (index.html 첫 화면 색 #010205)
    const top=Math.round(up*0.5); R(0,0,W,Math.min(H,top),'#080a1c');
    ctx.globalAlpha=clamp((t-10.5)/3); R(0,0,W,H,'#010205'); ctx.globalAlpha=1;
    for(let i=0;i<90;i++){ const y=((i*71)%420)-260+up*(0.5+(i%3)*0.25); if(y<0||y>H) continue; if(y>top&&t<11.5) continue; R((i*97+31)%W,y,1,1,Math.floor(t*2+i)%7?(i%3?'#8c98c8':'#cfd6ff'):'#ffffff'); }
  }
  const S=riderState(t); if(S.vis) drawChar(S,t,riderState);
  const c=cart(t); if(!c) { return; }
  if(c.fly) Carriage.trail(ctx,cart,t);
  if(!c.fly&&t<5.4) for(let i=0;i<12;i++){ const u=(t-4.6)/.8; ctx.globalAlpha=1-u; R(c.x+Math.cos(i)*u*46,c.y-4-Math.abs(Math.sin(i*2.1))*u*20,2,2,i%2?'#fff6d8':'#f6c27a'); ctx.globalAlpha=1; }
  Carriage.draw(ctx,c.x,c.y,{t,roll:c.roll,rider:t>=6.6?IMG.character_sheet:null,row:charIdx,shadow:!c.fly});
}

// ---------- 2막: 꺼지는 서울 ----------
const map=document.getElementById('seoul'),mg=map.getContext('2d');
let SEG=null;
function seoulInit(){
  const at={}; MAP.st.forEach(q=>{at[q[1].toFixed(1)+','+q[2].toFixed(1)]=q[0];});
  MAP.lines.forEach(l=>{ const r=RAIL[l.id]; if(!r||l.real) return;
    l.s.forEach(g=>{ const a=at[g[0].toFixed(1)+','+g[1].toFixed(1)],b=at[g[2].toFixed(1)+','+g[3].toFixed(1)],v=a&&b?r.seg[[a,b].sort().join('|')]:null; if(v!=null) g[4]=v; }); });
  SEG=[]; MAP.lines.forEach(l=>l.s.forEach(g=>{ const p=new Path2D(); Rails.segments.get(g).path.forEach(([x,y],i)=>i?p.lineTo(x,y):p.moveTo(x,y)); SEG.push({p,off:g[4],c:l.c}); }));
}
let baseMap=null,baseKey='';
function drawSeoul(t){
  if(!SEG) seoulInit();
  const d=Math.min(devicePixelRatio||1,2),w=Math.round(map.clientWidth*d),h=Math.round(map.clientHeight*d); if(!w||!h) return;
  if(map.width!==w||map.height!==h){map.width=w;map.height=h;baseKey='';}
  const [cx,cy]=MAP.proj(37.545,126.99),s=Math.max(w/700,h/600),ox=w/2-cx*s,oy=h/2-cy*s;
  const key=[w,h,Mega.revision].join(); if(key!==baseKey){ baseKey=key; baseMap=baseMap||document.createElement('canvas'); baseMap.width=w;baseMap.height=h; const b=baseMap.getContext('2d'); b.fillStyle='#05070d'; b.fillRect(0,0,w,h); Mega.draw(b,w,h,s,ox,oy,null,1); b.fillStyle='rgba(5,7,13,.36)'; b.fillRect(0,0,w,h); }
  // 21:00 → 01:20 을 12초에. 자정까지는 빨리, 막차가 몰린 00:30~01:00 은 천천히. 다 꺼지면 그대로 멈춰 있고, 시각 옆 버튼을 눌러야 처음부터 다시 켜진다
  const u=t, m=u<4?lerp(0,180,u/4):u<12?lerp(180,260,(u-4)/8):260;
  mg.setTransform(1,0,0,1,0,0); mg.drawImage(baseMap,0,0); mg.setTransform(s,0,0,s,ox,oy); mg.lineCap='round';
  mg.strokeStyle='#252C3C'; mg.lineWidth=1.6; for(const g of SEG) if(g.off<=m) mg.stroke(g.p);
  mg.lineWidth=2.6; for(const g of SEG) if(g.off>m){ mg.strokeStyle=g.c; mg.stroke(g.p); }
  mg.setTransform(1,0,0,1,0,0);
  const a=21*60+Math.floor(m); $('seoulClock').innerHTML=(String(Math.floor(a/60)%24).padStart(2,'0')+':'+String(a%60).padStart(2,'0')).replace(/\d/g,'<i>$&</i>');   // 숫자마다 같은 폭의 칸(css .clock i). tabular-nums 는 0에 빗금이 생겨 쓰지 않는다
}

// ---------- 막 넘기기 ----------
const $=(id)=>document.getElementById(id);
const CAPS=[[0,'평일 밤 00시 40분. 이야기하다 보니 벌써 이 시간.'],[6.2,'막차! 지금 뛰면 탈 수 있을까?'],[9.4,'서울대입구역 2호선, 마지막 열차는 00:48.'],[15,'조금만, 조금만 더…'],[17.9,'눈앞에서 막차가 떠났다.'],[22,'집에 어떻게 가지?'],[26.2,'버스? 택시? 찜질방? 아무것도 모르겠다.']];
const CAPS4=[[0,'이런 밤을 막을 수는 없을까?'],[2.6,'어, 저건…'],[4.8,'정해진 막차 안에서, 놓치지 않게.'],[8.8,'막지노선을 준비했다.']];
const END1=33, TALK=Q.has('talk');
// 화면 번호(act): 0 놓친 밤, 1 서울, 2 대도시, 3 호박마차, 4 데이터, 5 결론. 발표(?talk)에서만 데이터와 결론을 넣는다
const ORDER=TALK?[0,1,2,4,3,5]:[0,1,2,3], NAMES=['막차를 놓친 밤','서울의 밤','다른 대도시','막지노선','데이터','결론'];
if(TALK){ document.body.classList.add('talk'); try{sessionStorage.setItem('makcha-talk','1');localStorage.setItem('makcha-talk','1')}catch(e){} }
// 데이터(act 4)는 여섯 장(마지막은 문장 한 줄), 결론(act 5)은 두 장이다. 한 장 안의 순서는 data-step:
// 수집·정제·마지막 장(data-swipe)은 옆으로 밀면 빨간 강조가 다음 칸으로 가고 '다음'은 바로 다음 장으로,
// 분석(data-roll=btn)은 '다음'으로만, 회고(data-roll=x)는 '다음'이나 밀어서 넘긴다. 둘 다 옆으로 한 쪽씩
const PAGES=(a)=>a===4?6:a===5?2:1;
let page=1,step=1,steps=1,sec=null;
const roll=()=>sec&&sec.querySelector('[data-roll]'), swipe=()=>sec&&'swipe' in sec.dataset;
function setStep(n,how='smooth'){
  step=clamp(n,1,steps); sec.style.setProperty('--at',step);
  sec.querySelectorAll('[data-step]').forEach(e=>e.classList.toggle('on',+e.dataset.step===step));
  sec.querySelectorAll('.on').forEach(e=>e.classList.add('seen'));   // seen: 막대가 이때부터 자란다
  if(matchMedia('(prefers-reduced-motion:reduce)').matches) how='instant';
  const b=roll(); if(!b){ if(swipe()&&how!=='instant') sec.querySelector('.dx-three .on,.dx-flow .on,.dx-merge.on,.four .on').scrollIntoView({block:'nearest',behavior:how}); return; }   // 휴대폰: 강조한 칸이 보이게
  const p=b.children[step-1];
  if(how) b.scrollTo({left:p.offsetLeft,behavior:how});
}
// 수집·정제: 미는 만큼 빨간 줄이 따라오고, 놓으면 가까운 칸에 멈춘다. 트랙패드는 한 번 밀 때 한 칸
document.querySelectorAll('[data-swipe]').forEach(s=>{ let d=null,w=null;
  s.addEventListener('pointerdown',e=>{ if(e.isPrimary&&e.button===0) d={id:e.pointerId,x:e.clientX,y:e.clientY,from:step,on:false}; });
  addEventListener('pointermove',e=>{ if(!d||e.pointerId!==d.id) return; const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.on){ if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)) return d=null; if(Math.abs(dx)<10) return; d.on=true; s.classList.add('drag'); }
    const at=clamp(d.from-dx/Math.min(260,s.clientWidth/3),1,steps); if(Math.round(at)!==step) setStep(Math.round(at)); s.style.setProperty('--at',at); });
  const up=e=>{ if(!d||e.pointerId!==d.id) return; const {on,from,x}=d,dx=e.clientX-x; d=null; if(!on) return; s.classList.remove('drag'); setStep(e.type==='pointerup'&&step===from&&Math.abs(dx)>56?from-Math.sign(dx):step); };
  addEventListener('pointerup',up); addEventListener('pointercancel',up);
  s.addEventListener('wheel',e=>{ if(Math.abs(e.deltaX)<=Math.abs(e.deltaY)) return; e.preventDefault(); w=w||{x:0}; clearTimeout(w.t); w.t=setTimeout(()=>{w=null},140);
    if(w.done) return; w.x+=e.deltaX; if(Math.abs(w.x)>40){ w.done=true; setStep(step+Math.sign(w.x)); } },{passive:false}); });
// 회고: 휠·손가락으로 넘겨도 단계가 따라온다. 버튼으로 넘기는 중간에는 바꾸지 않게, 멈춘 뒤에 센다
document.querySelectorAll('[data-roll=x]').forEach(b=>{ let w=0; b.addEventListener('scroll',()=>{ clearTimeout(w); w=setTimeout(()=>{ if(b!==roll()) return;
  const at=b.scrollLeft+b.clientWidth/2, i=[...b.children].findLastIndex(p=>p.offsetLeft<=at)+1; if(i&&i!==step) setStep(i,null); },90); }); });
let act=0,pos=0,t=0,last=0,playing=true,leaving=false,ready=false,gate=false;
const stopAt=Q.has('t')?+Q.get('t'):null;
function show(n,at=0,pg=1,st=1){
  if(leaving) return; page=pg; pos=clamp(n,0,ORDER.length-1); act=ORDER[pos]; t=at; playing=true; gate=false; document.body.classList.remove('gate'); StorySound.scene(act,at); StorySound.run(true);
  document.body.dataset.act=act+1;
  document.querySelectorAll('[data-scene]').forEach(e=>{ e.hidden=!e.dataset.scene.includes(String(act+1))||(e.dataset.page&&+e.dataset.page!==page); });
  sec=document.querySelector('main>section:not([hidden])'); steps=Math.max(1,...[...sec.querySelectorAll('[data-step]')].map(e=>+e.dataset.step));
  sec.querySelectorAll('.seen').forEach(e=>e.classList.remove('seen')); setStep(swipe()?1:st,'instant');
  ['cmp','cmp2'].forEach(id=>{ if(ringOn(id)){ ringLoad(id); ringStart(id); } else ringStop(id); });   // 원 그림: 3번 화면(cmp), 데이터 3장(cmp2)
  document.querySelectorAll('#steps button').forEach((b,i)=>{ i===pos?b.setAttribute('aria-current','step'):b.removeAttribute('aria-current'); });
  soundLabel(); const end=act===5&&page===PAGES(5); $('next').textContent='다음 →'; $('next').hidden=end; document.body.classList.toggle('ended',end);   // 마지막 장: 버튼이 사라지고 화면이 닫힌다
  $('prev').disabled=pos===0; pauseLabel(); fit(); lastCap=null;
}
const pauseLabel=()=>{ $('pause').textContent=playing?'멈추기':'재생'; $('pause').setAttribute('aria-pressed',!playing); };
// 소리 버튼: 효과음이 있는 막(1번 놓친 밤, 5번 막지노선)에서만 보인다
const soundLabel=()=>{ const b=$('snd'),on=StorySound.on(); b.textContent=on?'소리 끄기':'소리 켜기'; b.setAttribute('aria-pressed',on); };
StorySound.onchange=soundLabel; $('snd').onclick=()=>StorySound.toggle();
// 발표용은 첫 화면에서 기다렸다가 눌러야 시작한다: 인사하는 동안 영상이 지나가지 않고, 브라우저가 소리를 막지도 않는다
function start(){ gate=false; document.body.classList.remove('gate'); playing=true; pauseLabel(); $('next').textContent='다음 →'; StorySound.wake(); StorySound.scene(0,0); StorySound.run(true); }
$('start').onclick=start; $('seoulAgain').onclick=()=>show(pos);
function leave(url){ if(leaving) return; leaving=true; StorySound.end(); try{sessionStorage.setItem('makcha-story','1')}catch(e){} document.body.classList.add('leave'); setTimeout(()=>{location.href=url;},450); }
const next=()=>gate?start():step<steps&&!swipe()?setStep(step+1):page<PAGES(act)?show(pos,0,page+1):act===3?leave('index.html?ride'):act===5?null:show(pos+1),
  prev=()=>step>1&&!swipe()?setStep(step-1):page>1?show(pos,0,page-1,99):pos&&show(pos-1,0,PAGES(ORDER[pos-1]),99), skip=()=>leave('index.html?space');
$('next').onclick=next; $('prev').onclick=prev; $('pause').onclick=()=>{ if(gate) return start(); playing=!playing; StorySound.run(playing); pauseLabel(); }; $('skip').onclick=(e)=>{e.preventDefault();skip();};
$('steps').innerHTML=ORDER.map((a,i)=>'<button type="button" data-i="'+i+'"><i>'+(i+1)+'</i><span>'+NAMES[a]+'</span></button>').join('');
$('steps').onclick=(e)=>{ const b=e.target.closest('button'); if(b) show(+b.dataset.i); };
const keys=(e)=>{ if(e.repeat||e.metaKey||e.ctrlKey) return; const btn=e.target.closest&&e.target.closest('button,a');
  const inside=e.view!==window;   // 비교 화면 안에서는 Space 가 그 화면의 재생·멈춤이다
  if(e.key==='ArrowRight'||e.key==='PageDown'||(e.key===' '&&!btn&&!inside)){ e.preventDefault(); next(); } else if(swipe()&&(e.key==='ArrowDown'||e.key==='ArrowUp')){ e.preventDefault(); setStep(step+(e.key==='ArrowDown'?1:-1)); } else if(e.key==='ArrowLeft'||e.key==='PageUp'){ e.preventDefault(); prev(); } else if(e.key==='Escape'&&act!==5) skip(); };
addEventListener('keydown',keys);
['cmp','cmp2'].forEach(id=>$(id).addEventListener('load',()=>{ try{ $(id).contentWindow.addEventListener('keydown',(e)=>{ if(e.target.tagName!=='INPUT') keys(e); }); }catch(e){} }));
// 3번 다른 대도시와 데이터 3장의 원 그림: 원 세 개만 크게, 고르기 버튼과 아래 설명은 숨김 (앱의 비교 화면은 그대로)
const BIG='.head,.key,.cover,.curve,.foot,.card .sub,.card .name span,.card .name a.open,.player{display:none!important}body{padding-bottom:76px!important}main{padding:0 16px!important}.grid{gap:16px!important}.card{padding:10px 12px 12px!important}.grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}.card iframe{max-width:none!important;width:100%!important}.card .pct{font-size:clamp(16px,8vw,40px)!important;letter-spacing:0!important}.card .name b{font-size:clamp(13px,5vw,20px)!important}.now{padding:4px 0 6px!important}.now .clock{font-size:clamp(20px,9vw,36px)!important}body.stuck .now{visibility:visible!important}';
// 3번은 화면을 꽉 채운다: 원 크기 = 칸 너비와 남은 높이 중 작은 쪽. 휴대폰은 세 원을 아래로 쌓는다
// 3번 분석 ①은 칸이 낮아서 도시 이름과 비율을 한 줄에 두고, 원은 행선지 글자 없이(?bare) 크게
const BIG2='body{justify-content:flex-start!important}.now{padding:6px 0 0!important}.now .clock{font-size:clamp(22px,2vw,36px)!important}.card{display:grid!important;grid-template-columns:1fr 1fr;align-items:center;gap:0 12px}.card .name{width:auto!important;justify-content:flex-end!important}.card .name b,.card .pct{font-size:clamp(15px,1.5vw,28px)!important}.card .pct{grid-area:1/2}.card iframe{grid-column:1/3;--s:min(calc(33.3vw - 8px),calc(100vh - 34px - 4.4vw))!important}';
const BIG3='html,body{overflow-x:hidden}body{padding-bottom:0!important}main{padding:0!important}.grid{width:100%;gap:0!important;max-width:none!important}main{display:flex;flex-direction:column}.now{order:1;position:static!important;padding:clamp(14px,3.4vh,36px) 0 0!important}.now .clock{min-width:0!important;padding:0!important;background:none!important;font-size:clamp(36px,3vw,60px)!important}.again{width:44px;height:44px;padding:0;display:grid;place-items:center;border:0;border-radius:50%;background:none;color:#C2C1BB;pointer-events:auto;cursor:pointer}.again:hover{color:#F3F1E7}.again:focus-visible{outline:2px solid #F3F1E7}.nowin{display:flex;align-items:center}.card{padding:0!important;border:0!important;background:none!important}.card .name{justify-content:center!important;margin:0!important}.card .name b{font-size:clamp(20px,1.8vw,34px)!important}.card .pct{margin:0!important;font-size:clamp(32px,3vw,60px)!important}.card .pct .off{display:none!important}@media(min-width:760px){body{min-height:100vh!important;display:flex;flex-direction:column;justify-content:center}.card iframe{--s:min(calc(33.3vw - 40px),calc(100vh - 84px - 8vw - 3.4vh));width:100%!important;height:var(--s)!important;aspect-ratio:auto!important}}@media(max-width:759px){.grid{grid-template-columns:1fr!important}main{padding-bottom:56px!important}.now{position:fixed!important;top:auto;left:0;right:0;bottom:0;padding:4px 0!important;background:#111214}}';
// 3번 원은 02:30까지 한 번만 재생하고 멈춘다(마지막 비율을 두고 말할 수 있게). 다시 들어오면 22:00부터 새로 재생
// 원 그림은 무거워서 시작 화면에서 미리 불러와 22:00 모습으로 그려 둔다(ringLoad). 화면에 들어오면 재생만 하고, 나가면 멈춘다
const ring=(id)=>{ try{ return $(id).contentWindow.compare; }catch(e){ return null; } };
function ringOn(id){ return id==='cmp'?act===2:act===4&&page===3; }
function ringLoad(id){ const f=$(id); if(!f.src) f.src=f.dataset.src; }
function ringStart(id){ const c=ring(id); if(!c||!$(id).classList.contains('on')) return; c.st.t=1320; c.draw(); if(!c.st.playing) $(id).contentDocument.getElementById('play').click(); }
function ringStop(id){ const c=ring(id); if(c&&c.st.playing) c.st.playing=false; }
setInterval(()=>{ const c=ring(act===2?'cmp':'cmp2'); if(c&&c.st.playing&&c.st.t>=1590) c.st.playing=false; },200);
const ringReady=(d)=>{ const m=[...d.querySelectorAll('.card iframe')]; return m.length&&m.every(f=>{ const s=f.contentDocument&&f.contentDocument.getElementById('stats'); return s&&/%/.test(s.textContent); }); };   // 원 세 개가 자료를 받아 그렸는지
['cmp','cmp2'].forEach(id=>$(id).addEventListener('load',()=>{ let n=0;
  try{ const d=$(id).contentDocument, st=d.createElement('style'); st.textContent=BIG+(id==='cmp'?BIG3:BIG3.replace('760px','200px').replace(/@media\(max-width:759px\).*$/,'')+BIG2);   // 데이터 3장은 칸이 좁아도 원 세 개를 나란히
    d.head.appendChild(st);
    const clk=d.getElementById('clock'),box=d.createElement('div'),again=d.createElement('button'); box.className='nowin'; clk.replaceWith(box);   // 시각 옆: 22:00부터 다시 보기
    again.className='again'; again.type='button'; again.title='처음부터 다시 보기'; again.setAttribute('aria-label','처음부터 다시 보기'); again.innerHTML=$('seoulAgain').innerHTML; again.onclick=()=>ringStart(id);
    box.append(clk,again); $(id).contentWindow.dispatchEvent(new Event('resize')); }catch(e){}
  const wait=setInterval(()=>{ let ok=true; try{ ok=ringReady($(id).contentDocument); }catch(e){} if(!ok&&++n<100) return;   // 5초가 지나면 있는 그대로 보여 준다
    clearInterval(wait); $(id).classList.add('on'); if(ringOn(id)) ringStart(id); if(id==='cmp'&&TALK) ringLoad('cmp2'); },50); }));
addEventListener('pageshow',(e)=>{ if(e.persisted){ leaving=false; document.body.classList.remove('leave'); show(0); } });   // 뒤로 가기로 돌아왔을 때

// 도트 화면 맞추기: 가로 화면은 전체, 세로 화면(휴대폰)은 크게 확대하고 주인공을 따라간다
let scale=1;
function fit(){ const box=$('film'),w=box.clientWidth,h=box.clientHeight; if(!w) return; scale=w>=h?Math.min(w/W,h/H):Math.max(w/W,Math.min(h*.76/H,w/150)); cv.style.width=W*scale+'px'; cv.style.height=H*scale+'px'; }
addEventListener('resize',fit);
function follow(){ const w=$('film').clientWidth,cw=W*scale; let x=(w-cw)/2; if(cw>w+1){ let fx=W/2; if(act===0){ const s=charState(t); if(s.vis) fx=t<9.4?s.x-clamp(s.x-112,0,320):s.x; else fx=112; } else { const c=cart(t); fx=c?lerp(60,Math.min(c.x,160),clamp((t-3)/2.6)):60; } x=clamp(w/2-fx*scale,w-cw,0); } cv.style.transform='translateX('+Math.round(x)+'px)'; }
function fade(a){ if(a<=0) return; ctx.globalAlpha=clamp(a); R(0,0,W,H,'#05060d'); ctx.globalAlpha=1; }
let lastCap=null;
function frame(){
  if(act===0||act===3){
    ctx.clearRect(0,0,W,H);
    if(act===0){ if(t<9.4) drawBeat1(t); else if(t<15) drawBeat2(t); else if(t<22) drawBeat3(t); else drawBeat4(t);
      for(const b of [9.4,15,22]){ const d=t-b; if(Math.abs(d)<.35) fade(1-Math.abs(d)/.35); } }
    else drawRide(t);
    if(t<.4) fade(1-t/.4); follow();
    let cap=''; if(!gate) for(const [a,x] of (act?CAPS4:CAPS)) if(t>=a) cap=x; if(cap!==lastCap){ lastCap=cap; $('cap').textContent=cap; }
    document.body.classList.toggle('title',act===3&&t>=8.8);
  } else { document.body.classList.remove('title'); if(act===1) drawSeoul(t); }
}
function tick(now){
  requestAnimationFrame(tick); const dt=Math.min(.1,(now-last)/1000); last=now; if(!ready||leaving) return;
  if(stopAt!=null) t=stopAt; else if(playing) t+=dt;
  if(stopAt==null&&playing) StorySound.at(t);
  if(stopAt==null){ if(act===0&&t>=END1) return show(1); if(act===3&&t>=RIDE_END) { frame(); return leave('index.html?ride'); } }
  frame();
}
Promise.all([...names.map(n=>new Promise(r=>{const i=new Image();i.onload=()=>{IMG[n]=i;r()};i.onerror=r;i.src='img/story/'+n+'.png'})),document.fonts.load('9px Galmuri9','막'),document.fonts.load('11px Galmuri11','막')])
  .catch(()=>{}).then(()=>{ if(names.some(n=>!IMG[n])) return skip(); ready=true; document.body.classList.add('ready'); setTimeout(()=>ringLoad('cmp'),gate?0:1200); });   // 그림을 못 받으면 이야기는 건너뛴다
show((+Q.get('s')||1)-1);
if(TALK&&!Q.has('s')&&stopAt==null){ gate=true; playing=false; document.body.classList.add('gate'); pauseLabel(); $('next').textContent='시작 →'; }
requestAnimationFrame(tick);
window.story={get act(){return act},get pos(){return pos},get t(){return t},show};   // 시험용
})();
