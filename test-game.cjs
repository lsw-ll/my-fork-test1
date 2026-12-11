// DOM 대체 환경에서 실제 index.html의 게임 스크립트를 검증한다.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
let now = 100, nextId = 0;
const frames = new Map(), events = {}, elements = {};
const ctx = new Proxy({}, { get: (o,k) => o[k] || (() => {}) });
for (const id of ['gameCanvas','overlay','scoreDisplay','levelDisplay','linesDisplay','restartBtn']) {
  const classes = new Set();
  elements[id] = { width:300,height:600,textContent:'',getContext:()=>ctx,
    classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)},
    addEventListener:(k,fn)=>{events[id+':'+k]=fn;} };
}
const sandbox = vm.createContext({
  document:{getElementById:id=>elements[id],addEventListener:(k,fn)=>{events[k]=fn;}},
  performance:{now:()=>now},
  requestAnimationFrame:fn=>{frames.set(++nextId,fn);return nextId;},
  cancelAnimationFrame:id=>frames.delete(id), console
});
vm.runInContext(script, sandbox);
const run = s => vm.runInContext(s, sandbox);
const value = s => JSON.parse(JSON.stringify(run(s)));
const key = (key,code='') => {let blocked=false;events.keydown({key,code,preventDefault(){blocked=true;}});return blocked;};
let passed=0;
function test(name,fn) { fn(); passed++; console.log('PASS '+name); }
test('20x10 board / independent rows',()=>{
 assert.equal(run('board.length'),20);assert.equal(run('board[0].length'),10);
 run('board[0][0]="red"');assert.equal(run('board[1][0]'),null);run('initBoard()');
});
test('spawn centered / shape copied',()=>{
 run('createPiece()');assert.equal(run('currentPiece.x'),run('Math.floor((COLS-currentPiece.shape[0].length)/2)'));
 const before=run('JSON.stringify(SHAPES)');run('currentPiece.shape[0][0]=99');assert.equal(run('JSON.stringify(SHAPES)'),before);
});
test('left/right/floor/fixed-block collision',()=>{
 run('initBoard();currentPiece={shape:[[1]],color:"red",x:0,y:19}');
 assert.equal(run('isCollision(currentPiece,-1,0)'),true);assert.equal(run('isCollision(currentPiece,0,1)'),true);
 run('currentPiece.x=9');assert.equal(run('isCollision(currentPiece,1,0)'),true);
 run('currentPiece={shape:[[1]],color:"red",x:4,y:4};board[5][4]="blue"');
 assert.equal(run('isCollision(currentPiece,0,1)'),true);assert.equal(run('isCollision(currentPiece,1,0)'),false);
});
test('rectangular rotation / original immutable / four turns',()=>{
 assert.deepEqual(value('rotate([[1,1,1,1]])'),[[1],[1],[1],[1]]);
 assert.deepEqual(value('rotate([[0,1,0],[1,1,1]])'),[[1,0],[1,1],[1,0]]);
 assert.equal(run('JSON.stringify(rotate(rotate(rotate(rotate(SHAPES.L)))))'),run('JSON.stringify(SHAPES.L)'));
});
test('place only occupied cells',()=>{
 run('initBoard();currentPiece={shape:[[0,1],[1,1]],color:"red",x:2,y:18};placePiece()');
 assert.equal(run('board[18][2]'),null);assert.equal(run('board.flat().filter(Boolean).length'),3);
});
for(let n=1;n<=4;n++) test(n+' line clear and score',()=>{
 run(`initBoard();score=0;level=1;linesCleared=0;for(let r=ROWS-${n};r<ROWS;r++)board[r].fill('blue');clearLines()`);
 assert.equal(run('score'),[0,100,300,500,800][n]);assert.equal(run('linesCleared'),n);
 assert.equal(run('board.length'),20);assert.equal(run('board.flat().filter(Boolean).length'),0);
});
test('line shift preserves partial row',()=>{
 run('initBoard();score=0;level=1;linesCleared=0;board[18][0]="red";board[19].fill("blue");clearLines()');
 assert.equal(run('board[19][0]'),'red');assert.equal(run('board[0].every(c=>c===null)'),true);
});
test('level threshold uses previous level for score',()=>{
 run('initBoard();score=0;level=1;linesCleared=9;board[19].fill("red");clearLines()');
 assert.equal(run('score'),100);assert.equal(run('level'),2);assert.equal(run('dropInterval'),900);
 run('board[19].fill("red");clearLines()');assert.equal(run('score'),300);
});
test('minimum drop interval 100ms',()=>{
 run('initBoard();linesCleared=99;level=10;board[19].fill("red");clearLines()');assert.equal(run('dropInterval'),100);
});
test('keyboard movement / soft drop / prevent scroll',()=>{
 run('startGame();currentPiece={shape:[[1]],color:"red",x:4,y:4}');
 assert.equal(key('ArrowLeft'),true);assert.equal(run('currentPiece.x'),3);
 key('ArrowRight');assert.equal(run('currentPiece.x'),4);key('ArrowDown');assert.equal(run('currentPiece.y'),5);
});
test('rotation cancelled at wall',()=>{
 run('initBoard();currentPiece={shape:[[1],[1],[1],[1]],color:"cyan",x:9,y:2}');
 const before=run('JSON.stringify(currentPiece.shape)');key('ArrowUp');assert.equal(run('JSON.stringify(currentPiece.shape)'),before);
});
test('hard drop locks and creates next piece without bonus',()=>{
 run('startGame();currentPiece={shape:[[1]],color:"red",x:0,y:0}');key(' ','Space');
 assert.equal(run('board[19][0]'),'red');assert.equal(run('currentPiece.y'),0);assert.equal(run('score'),0);
});
test('automatic gravity before/at interval',()=>{
 run('startGame();currentPiece={shape:[[1]],color:"red",x:0,y:0}');
 function frame(t){now=t;const [id,fn]=frames.entries().next().value;frames.delete(id);fn(t);}
 frame(1099);assert.equal(run('currentPiece.y'),0);frame(1100);assert.equal(run('currentPiece.y'),1);
});
test('spawn collision shows game-over / ignores input',()=>{
 run('initBoard();gameOver=false;for(let c=3;c<=6;c++)board[0][c]="blue";currentPiece={shape:[[1]],color:"red",x:0,y:19};dropPiece()');
 assert.equal(run('gameOver'),true);assert.equal(elements.overlay.classList.contains('show'),true);
 const before=run('JSON.stringify(currentPiece)');key('ArrowLeft');assert.equal(run('JSON.stringify(currentPiece)'),before);
});
test('restart resets state / overlay / single scheduled loop',()=>{
 events['restartBtn:click']();events['restartBtn:click']();
 assert.equal(run('gameOver'),false);assert.equal(run('score'),0);assert.equal(run('level'),1);assert.equal(run('linesCleared'),0);
 assert.equal(run('board.flat().filter(Boolean).length'),0);assert.equal(elements.overlay.classList.contains('show'),false);
 assert.equal(frames.size,1);assert.equal(run('lastTime'),now);
});
console.log(`\n${passed}/${passed} checks passed`);
