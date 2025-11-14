// Enhanced SOS Game logic with AI, sounds, animations, and high-score storage
(function(){
  const boardEl = document.getElementById('board');
  const sizeSelect = document.getElementById('size');
  const pickS = document.getElementById('pickS');
  const pickO = document.getElementById('pickO');
  const currentEl = document.getElementById('current');
  const messageEl = document.getElementById('message');
  const score0El = document.getElementById('score0');
  const score1El = document.getElementById('score1');
  const undoBtn = document.getElementById('undo');
  const restartBtn = document.getElementById('restart');
  const vsAICheck = document.getElementById('vsAI');
  const aiDifficulty = document.getElementById('aiDifficulty');
  const soundToggle = document.getElementById('soundToggle');
  const hsList = document.getElementById('hsList');
  const clearHS = document.getElementById('clearHS');
  const player1NameIn = document.getElementById('player1Name');
  const player2NameIn = document.getElementById('player2Name');
  const startPlayerSel = document.getElementById('startPlayer');
  const startGameBtn = document.getElementById('startGame');

  // audio
  let audioEnabled = true;
  let audioCtx = null;
  function ensureAudio(){ if(!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
  function playTone(freq=440, time=0.08, vol=0.06){ if(!audioEnabled) return; try{ ensureAudio(); const o=audioCtx.createOscillator(); const g=audioCtx.createGain(); o.type='sine'; o.frequency.value=freq; g.gain.value=vol; o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime+time); }catch(e){} }

  // confetti
  function spawnConfetti(count=18){
    const colors = ['#ff6b6b','#6be7ff','#ffd66b','#9dff6b','#c86bff'];
    for(let i=0;i<count;i++){
      const el = document.createElement('div');
      el.className = 'confetti-piece';
      const w = 8 + Math.random()*10; el.style.width = w+'px'; el.style.height = (w*1.4)+'px';
      el.style.left = (20 + Math.random()*60)+'%';
      el.style.top = (10 + Math.random()*60)+'%';
      el.style.background = colors[Math.floor(Math.random()*colors.length)];
      document.body.appendChild(el);
      const dx = (Math.random()-0.5)*800; const dy = 600 + Math.random()*400; const rot = (Math.random()-0.5)*720;
      el.animate([{transform:'translate(0,0) rotate(0deg)', opacity:1},{transform:`translate(${dx}px, ${dy}px) rotate(${rot}deg)`, opacity:0}], {duration:1600+Math.random()*800, easing:'cubic-bezier(.2,.7,0,1)'});
      setTimeout(()=>el.remove(), 2400);
    }
  }

  let state = {
    size: 3,
    board: [],
    current: 0,
    scores: [0,0],
    history: []
  };
  let selectedLetter = 'S';

  // High score storage
  const HS_KEY = 'sos_high_scores_v1';
  function loadHighScores(){ try{ return JSON.parse(localStorage.getItem(HS_KEY) || '[]') }catch(e){return []} }
  function saveHighScores(list){ localStorage.setItem(HS_KEY, JSON.stringify(list)); renderHighScores(); }
  function renderHighScores(){ const list = loadHighScores(); hsList.innerHTML = ''; list.slice(0,5).forEach(item=>{ const li = document.createElement('li'); li.textContent = `${item.name} — ${item.score} (${new Date(item.date).toLocaleDateString()})`; hsList.appendChild(li); }); if(list.length===0){ hsList.innerHTML = '<li style="color:var(--muted)">No scores yet</li>'; } }
  function recordHighScore(name, score){ if(!name) return; const list = loadHighScores(); list.push({name,score,date:Date.now()}); list.sort((a,b)=>b.score - a.score); saveHighScores(list.slice(0,20)); }

  // helper: get empty indices from arbitrary board array
  function getEmptyIndicesFromBoard(boardArr){ return boardArr.map((v,i)=> v? -1 : i).filter(i=>i>=0); }

  // helper: enable/disable controls (used when AI thinking or game over)
  function setControlsEnabled(enabled){
    pickS.disabled = !enabled;
    pickO.disabled = !enabled;
    sizeSelect.disabled = !enabled;
    startGameBtn.disabled = !enabled;
    aiDifficulty.disabled = !enabled;
    vsAICheck.disabled = !enabled;
    player1NameIn.disabled = !enabled;
    player2NameIn.disabled = !enabled;
    startPlayerSel.disabled = !enabled;
    undoBtn.disabled = !enabled;
    // leave sound toggle available
  }

  // wire start button
  startGameBtn.addEventListener('click', ()=>{ startGame(); setControlsEnabled(true); });

  function init(sz = 3){
    state.size = sz;
    state.board = Array(sz*sz).fill(null);
    state.current = 0;
    state.scores = [0,0];
    state.history = [];
    renderBoard();
    updateUI();
    showMessage('Mulai permainan!');
    renderHighScores();
  }

  function startGame(){
    // reset board and scores, set starting player
    state.board = Array(state.size*state.size).fill(null);
    state.scores = [0,0];
    state.history = [];
    // set names from inputs
    updateUI();
    // set starting player
    state.current = startPlayerSel.value === 'p2' ? 1 : 0;
    renderBoard();
    updateUI();
    showMessage(`${getPlayerName(state.current)} mulai.`);
    // if AI starts
    if(vsAICheck.checked && state.current===1){ setControlsEnabled(false); setTimeout(()=>aiMakeMove(), 500 + Math.random()*300); }
  }

  function getPlayerName(p){
    if(p===0) return (player1NameIn && player1NameIn.value) ? player1NameIn.value : 'Player 1';
    // player 2 may be AI
    if(vsAICheck.checked) return (player2NameIn && player2NameIn.value) ? player2NameIn.value + ' (AI)' : 'AI';
    return (player2NameIn && player2NameIn.value) ? player2NameIn.value : 'Player 2';
  }

  function renderBoard(){
    const n = state.size;
    boardEl.innerHTML = '';
    boardEl.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    boardEl.style.gridGap = '10px';
    for(let i=0;i<n*n;i++){
      const cell = document.createElement('button');
      cell.className = 'cell';
      cell.dataset.index = i;
      cell.setAttribute('aria-label', `Cell ${i+1}`);
      cell.addEventListener('click', ()=> onCellClick(i));
      boardEl.appendChild(cell);
    }
    refreshCells();
  }

  // Unified placement function used by both human and AI
  function placeLetter(idx, letter, actorIsAI=false){
    if(state.board[idx]) return false;
    const prevCurrent = state.current;
    state.board[idx] = letter;
    const sequences = findFormedSequences(idx, letter);
    const formedCount = sequences.length;
    if(formedCount>0){
      state.scores[state.current] += formedCount;
      sequences.forEach(seq => highlightSequenceOnce(seq));
      playTone(650, 0.12, 0.08);
      // keep turn
    } else {
      state.current = 1 - state.current;
      playTone(280, 0.06, 0.04);
    }
    state.history.push({idx,letter,player:prevCurrent,formedCount,sequences,prevCurrent});
    const cell = boardEl.children[idx]; if(cell){ cell.classList.add('pulse'); setTimeout(()=>cell.classList.remove('pulse'), 380); }
    refreshCells(); updateUI(); checkGameEnd();
    // manage controls: disable while AI thinking
    if(vsAICheck.checked && state.current===1){
      setControlsEnabled(false);
      setTimeout(()=> aiMakeMove(), 450 + Math.random()*300);
    } else {
      setControlsEnabled(true);
    }
    return true;
  }

  function onCellClick(idx){
    // if it's AI's turn, ignore clicks
    if(vsAICheck.checked && state.current===1) return;
    if(state.board[idx]) return;
    placeLetter(idx, selectedLetter, false);
  }

  function findFormedSequences(index, letter){
    const n = state.size;
    const r = Math.floor(index / n);
    const c = index % n;
    const dirs = [[0,1],[1,0],[1,1],[1,-1]];
    const sequences = [];
    const toIdx = (rr,cc)=> rr>=0 && rr<n && cc>=0 && cc<n ? rr*n+cc : -1;
    for(const [dr,dc] of dirs){
      if(letter === 'S'){
        const i1 = toIdx(r,c); const i2 = toIdx(r+dr,c+dc); const i3 = toIdx(r+2*dr,c+2*dc);
        if(i1>=0 && i2>=0 && i3>=0 && state.board[i1]==='S' && state.board[i2]==='O' && state.board[i3]==='S') sequences.push([i1,i2,i3]);
        const j1 = toIdx(r-2*dr,c-2*dc); const j2 = toIdx(r-dr,c-dc); const j3 = toIdx(r,c);
        if(j1>=0 && j2>=0 && j3>=0 && state.board[j1]==='S' && state.board[j2]==='O' && state.board[j3]==='S') sequences.push([j1,j2,j3]);
      }
      if(letter === 'O'){
        const m1 = toIdx(r-dr,c-dc); const m2 = toIdx(r,c); const m3 = toIdx(r+dr,c+dc);
        if(m1>=0 && m2>=0 && m3>=0 && state.board[m1]==='S' && state.board[m2]==='O' && state.board[m3]==='S') sequences.push([m1,m2,m3]);
      }
    }
    // dedupe
    const uniq = []; const seen = new Set(); for(const s of sequences){ const key = s.join('-'); if(!seen.has(key)){ seen.add(key); uniq.push(s); } }
    return uniq;
  }

  function highlightSequenceOnce(seq){ seq.forEach(i=>{ const c = boardEl.children[i]; if(c) c.classList.add('highlight'); }); setTimeout(()=> seq.forEach(i=>{ const c = boardEl.children[i]; if(c) c.classList.remove('highlight'); }), 1200); spawnConfetti(6); }

  function refreshCells(){ state.board.forEach((v,i)=>{ const cell = boardEl.children[i]; if(!cell) return; cell.textContent = v||''; if(v) cell.classList.add('filled'); else cell.classList.remove('filled'); }); }

  function playerName(p){ return getPlayerName(p); }

  function updateUI(){ score0El.textContent = state.scores[0]; score1El.textContent = state.scores[1]; currentEl.textContent = `${playerName(state.current)} (${selectedLetter})`; soundToggle.textContent = `Suara: ${audioEnabled ? 'On' : 'Off'}`; }

  function showMessage(txt){ messageEl.textContent = txt; }

  function checkGameEnd(){
    if(state.board.every(v=>v)){
      const [a,b] = state.scores;
      let winnerName = null; let text = '';
      if(a>b){ text = `Game selesai — ${getPlayerName(0)} menang ${a}:${b}`; winnerName = getPlayerName(0); }
      else if(b>a){ text = `Game selesai — ${getPlayerName(1)} menang ${b}:${a}`; winnerName = getPlayerName(1); }
      else { text = `Game selesai — Seri ${a}:${b}`; }
      showMessage(text);
      playTone(980, 0.18, 0.15);
      if(winnerName) recordHighScore(winnerName, Math.max(a,b));
      // disable controls after end
      setControlsEnabled(false);
    }
  }

  // Undo
  function undo(){
    if(state.history.length===0){ showMessage('Tidak ada langkah untuk di-undo'); return; }
    const mv = state.history.pop(); state.board[mv.idx] = null; if(mv.formedCount>0) state.scores[mv.player] = Math.max(0, state.scores[mv.player]-mv.formedCount); state.current = mv.prevCurrent; refreshCells(); updateUI(); showMessage(`${playerName(state.current)} kembali giliran.`);
  }

  // Restart
  function restart(){ init(state.size); }

  // AI logic
  function getEmptyIndices(){ return state.board.map((v,i)=> v? -1 : i).filter(i=>i>=0); }
  function simulateFormed(idx, letter, boardArr){ // returns how many SOS would be formed
    const n = state.size; const r = Math.floor(idx/n); const c = idx % n; const dirs = [[0,1],[1,0],[1,1],[1,-1]]; const sequences = []; const toIdx=(rr,cc)=> rr>=0 && rr<n && cc>=0 && cc<n ? rr*n+cc : -1;
    for(const [dr,dc] of dirs){ if(letter==='S'){ const i1=toIdx(r,c), i2=toIdx(r+dr,c+dc), i3=toIdx(r+2*dr,c+2*dc); if(i1>=0&&i2>=0&&i3>=0&&boardArr[i1]==='S'&&boardArr[i2]==='O'&&boardArr[i3]==='S') sequences.push([i1,i2,i3]); const j1=toIdx(r-2*dr,c-2*dc), j2=toIdx(r-dr,c-dc), j3=toIdx(r,c); if(j1>=0&&j2>=0&&j3>=0&&boardArr[j1]==='S'&&boardArr[j2]==='O'&&boardArr[j3]==='S') sequences.push([j1,j2,j3]); } if(letter==='O'){ const m1=toIdx(r-dr,c-dc), m2=toIdx(r,c), m3=toIdx(r+dr,c+dc); if(m1>=0&&m2>=0&&m3>=0&&boardArr[m1]==='S'&&boardArr[m2]==='O'&&boardArr[m3]==='S') sequences.push([m1,m2,m3]); } }
    // unique
    const seen = new Set(); let count =0; for(const s of sequences){ const k=s.join('-'); if(!seen.has(k)){ seen.add(k); count++; } } return count;
  }

  function chooseAIMove(){
    const empties = getEmptyIndices(); if(empties.length===0) return null;
    const difficulty = aiDifficulty.value || 'easy';
    if(difficulty==='easy'){
      const idx = empties[Math.floor(Math.random()*empties.length)]; const letter = Math.random()<0.55 ? 'S':'O'; return {idx,letter};
    }

    
    // hard: check for opponent immediate wins and block
    // find indices where opponent could immediately form SOS
    const opp = 0; const me = 1; // when AI is player 1 or 2? We treat AI as player 1 when current===1
    const opponentIndex = 0; // opponent is human (player 0)
    // gather opponent immediate winning indices
    const opponentWinningIndices = new Set();
    for(const j of empties){ for(const l of ['S','O']){ const cp = state.board.slice(); cp[j]=l; const oppForms = simulateFormed(j,l,cp); if(oppForms>0){ opponentWinningIndices.add(j); } } }
    // if there's an immediate threat, block by occupying one of those indices
    if(opponentWinningIndices.size>0){ const candidates = Array.from(opponentWinningIndices); const idx = candidates[Math.floor(Math.random()*candidates.length)]; // choose one to block
      // pick letter that is most neutral (S preferred)
      return {idx, letter:'S'};
    }

    // otherwise evaluate moves with a lightweight lookahead
    let best = null; let bestScore = -Infinity;
    for(const idx of empties){ for(const letter of ['S','O']){
      const copy = state.board.slice(); copy[idx]=letter;
      const myForms = simulateFormed(idx, letter, copy);
      let score = myForms*200; // immediate forms are highly valuable
      // if myForms>0, AI keeps turn -> simulate best second immediate move
      if(myForms>0){
        // find best second immediate
        let secondBest = 0;
        const empt2 = getEmptyIndicesFromBoard(copy);
        for(const j of empt2){ for(const l of ['S','O']){ const cp2 = copy.slice(); cp2[j]=l; const forms2 = simulateFormed(j,l,cp2); if(forms2>secondBest) secondBest=forms2; } }
        score += secondBest*140;
      } else {
        // if no immediate forms, consider opponent's max immediate after our move
        let oppMax = 0; const empt2 = getEmptyIndicesFromBoard(copy);
        for(const j of empt2){ for(const l of ['S','O']){ const cp2 = copy.slice(); cp2[j]=l; const oppForms = simulateFormed(j,l,cp2); if(oppForms>oppMax) oppMax=oppForms; } }
        score -= oppMax*120;
      }
      // positional preference (center)
      const n = state.size; const r = Math.floor(idx/n), c = idx % n; const center = (n-1)/2; const dist = Math.abs(r-center)+Math.abs(c-center); score -= dist*2;
      if(score>bestScore){ bestScore=score; best={idx,letter,score}; }
    }}
    if(best) return {idx:best.idx, letter:best.letter};
    // fallback random
    const idx = empties[Math.floor(Math.random()*empties.length)]; return {idx, letter: Math.random()<0.55?'S':'O'};
  }

  function aiMakeMove(){
    if(!vsAICheck.checked) return;
    if(state.current!==1) return;
    const move = chooseAIMove(); if(!move) return;
    // let AI pick its letter visually
    selectedLetter = move.letter;
    // apply
    placeLetter(move.idx, move.letter, true);
    // small sound
    playTone(420, 0.09, 0.06);
  }

  // UI wiring
  pickS.addEventListener('click', ()=>{ selectedLetter='S'; pickS.classList.add('active'); pickO.classList.remove('active'); updateUI(); });
  pickO.addEventListener('click', ()=>{ selectedLetter='O'; pickO.classList.add('active'); pickS.classList.remove('active'); updateUI(); });
  sizeSelect.addEventListener('change', ()=>{ init(parseInt(sizeSelect.value,10)); });
  undoBtn.addEventListener('click', ()=>{ undo(); });
  restartBtn.addEventListener('click', ()=>{ restart(); });
  soundToggle.addEventListener('click', ()=>{ audioEnabled = !audioEnabled; if(audioEnabled){ ensureAudio(); } updateUI(); });
  clearHS.addEventListener('click', ()=>{ localStorage.removeItem(HS_KEY); renderHighScores(); });

  // Start
  init(3);
})();
