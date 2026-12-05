import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../backend/Code.gs', import.meta.url), 'utf8');

class Range {
  constructor(sheet, row, col, rows, cols) { Object.assign(this,{sheet,row,col,rows,cols}); }
  getValues() {
    return Array.from({length:this.rows},(_,r)=>Array.from({length:this.cols},(_,c)=>this.sheet.values[this.row-1+r]?.[this.col-1+c] ?? ''));
  }
  setValues(matrix) {
    matrix.forEach((line,r)=>line.forEach((value,c)=>{
      const y=this.row-1+r, x=this.col-1+c;
      while(this.sheet.values.length<=y) this.sheet.values.push([]);
      while(this.sheet.values[y].length<=x) this.sheet.values[y].push('');
      this.sheet.values[y][x]=value;
    }));
  }
}
class Sheet {
  constructor(name){this.name=name;this.values=[];}
  getName(){return this.name;}
  setName(name){this.name=name;return this;}
  getLastRow(){let last=0;this.values.forEach((r,i)=>{if(r.some(v=>v!==''&&v!==null&&v!==undefined))last=i+1;});return last;}
  getLastColumn(){return Math.max(0,...this.values.map(r=>r.length));}
  getRange(row,col,rows,cols){return new Range(this,row,col,rows,cols);}
  appendRow(row){this.values.push([...row]);}
  setFrozenRows(){}
}
class Spreadsheet {
  constructor(id){this.id=id;this.sheets=[new Sheet('Sheet1')];}
  getId(){return this.id;}
  getUrl(){return 'https://docs.google.test/spreadsheets/d/'+this.id;}
  getName(){return 'Test sheet';}
  getSheets(){return this.sheets;}
  getSheetByName(name){return this.sheets.find(s=>s.name===name)||null;}
  insertSheet(name){const s=new Sheet(name);this.sheets.push(s);return s;}
}
function makeRuntime({activeSpreadsheet=null,openVoting=true}={}){
  const props=new Map(), cache=new Map(), sheets=new Map();
  let serial=0;
  if(activeSpreadsheet) sheets.set(activeSpreadsheet.id,activeSpreadsheet);
  const context={
    console,
    Date,
    JSON,
    Math,
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v)})},
    SpreadsheetApp:{
      create:()=>{const ss=new Spreadsheet('sheet-'+(++serial));sheets.set(ss.id,ss);return ss;},
      getActiveSpreadsheet:()=>activeSpreadsheet,
      openById:id=>{const ss=sheets.get(id);if(!ss)throw Error('missing spreadsheet');return ss;},
      flush:()=>{}
    },
    LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
    CacheService:{getScriptCache:()=>({get:k=>cache.get(k)||null,put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},
    Utilities:{
      getUuid:()=>crypto.randomUUID(),
      DigestAlgorithm:{SHA_256:'SHA-256'},
      Charset:{UTF_8:'utf8'},
      computeDigest:(algo,value)=>Array.from(crypto.createHash('sha256').update(value,'utf8').digest())
    }
  };
  vm.runInNewContext(source,context);
  const ssResult=context.initializeSpreadsheet_();
  const ss=sheets.get(ssResult.spreadsheetId);
  const config=ss.getSheetByName('Configuracao');
  const statusRow=config.values.findIndex(r=>r[0]==='STATUS_VOTACAO')+1;
  if(openVoting) config.getRange(statusRow,2,1,1).setValues([['ABERTA']]);
  return {context,ss,cache,props};
}



test('getUiBootstrap retorna catálogo completo e votação fechada',()=>{
  const {context}=makeRuntime({openVoting:false});
  const bootstrap=context.getUiBootstrap();
  assert.equal(bootstrap.status,'FECHADA');
  assert.equal(bootstrap.minRanking,5);
  assert.equal(bootstrap.projects.length,46);
  assert.equal(bootstrap.projects.filter(p=>p.modalidade==='Mostra Nacional').length,24);
  assert.equal(bootstrap.projects.filter(p=>p.modalidade==='Mostra de Extensão').length,22);
});

test('Apps Script reutiliza a planilha vinculada durante a configuração inicial',()=>{
  const bound=new Spreadsheet('bound-sheet');
  const {ss,props}=makeRuntime({activeSpreadsheet:bound});
  assert.equal(ss,bound);
  assert.equal(props.get('SPREADSHEET_ID'),'bound-sheet');
  assert.ok(ss.getSheetByName('Projetos'));
  assert.ok(ss.getSheetByName('Codigos'));
  assert.ok(ss.getSheetByName('Avaliacoes'));
  assert.ok(ss.getSheetByName('Configuracao'));
});
const token='TOKEN-SINTETICO-NAO-PRODUCAO-123456789';
const payload=(id,project='NAC-001',code=token)=>({id_requisicao:id,codigo:code,id_projeto:project,notas:[4,5,4,3]});

test('Apps Script aceita um código em projetos diferentes e bloqueia repetição no mesmo projeto',()=>{
  const {context,ss}=makeRuntime();
  context.registerVoteCode_(token);
  const journey=context.journey_({codigo:token});
  const firstId=journey.items[0].id, secondId=journey.items[1].id;
  const a=context.submitVote(payload('req_12345678901234567890',firstId));
  const b=context.submitVote(payload('req_22345678901234567890',secondId));
  assert.equal(a.score,4.00); assert.equal(b.ok,true);
  const before=ss.getSheetByName('Avaliacoes').getLastRow();
  assert.throws(()=>context.submitVote(payload('req_32345678901234567890',firstId)),/VOTO_DUPLICADO/);
  assert.equal(ss.getSheetByName('Avaliacoes').getLastRow(),before);
});

test('Apps Script valida token e notas no servidor',()=>{
  const {context}=makeRuntime();
  context.registerVoteCode_(token);
  assert.throws(()=>context.submitVote(payload('req_42345678901234567890','NAC-001','TOKEN-INVALIDO-123456789012345')),/CODIGO_INVALIDO/);
  assert.throws(()=>context.submitVote({...payload('req_52345678901234567890'),notas:[4,5,4.5,3]}),/notas inteiras/);
  assert.throws(()=>context.submitVote({...payload('req_62345678901234567890'),id_projeto:'NAC-999'}),/Projeto inexistente/);
});

test('Apps Script emite recibo idempotente e ranking sem hash de token',()=>{
  const {context}=makeRuntime();
  context.registerVoteCode_(token);
  const id=context.journey_({codigo:token}).items[0].id;
  const first=context.submitVote(payload('req_72345678901234567890',id));
  const retry=context.submitVote(payload('req_72345678901234567890',id));
  assert.equal(retry.idempotent,true);
  assert.equal(retry.receipt,first.receipt);
  assert.equal(retry.score,first.score);
  assert.throws(
    ()=>context.submitVote({...payload('req_72345678901234567890',id),notas:[5,5,5,5]}),
    /ID_REQUISICAO_REUTILIZADO/,
  );
  const ranking=context.getPublicRanking(id.startsWith('NAC')?'Mostra Nacional':'Mostra de Extensão');
  const underSample=ranking.items.find(x=>x.id===id);
  assert.equal(underSample.total,1);
  assert.equal(underSample.elegivel,false);
  assert.equal(underSample.media,null);
  assert.equal(underSample.criterios,null);
  assert.equal(underSample.posicao,null);
  assert.equal(JSON.stringify(ranking).includes(token),false);
});

test('duas submissões concorrentes do mesmo par geram uma única linha',async()=>{
  const {context,ss}=makeRuntime();
  context.registerVoteCode_(token);
  const id=context.journey_({codigo:token}).items[0].id;
  const results=await Promise.allSettled([
    Promise.resolve().then(()=>context.submitVote(payload('req_82345678901234567890',id))),
    Promise.resolve().then(()=>context.submitVote(payload('req_92345678901234567890',id)))
  ]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.filter(r=>r.status==='rejected').length,1);
  assert.equal(ss.getSheetByName('Avaliacoes').getLastRow(),2);
});

test('Servidor rejeita nova avaliação com votação fechada sem gravar',()=>{
  const {context,ss}=makeRuntime({openVoting:false});
  context.registerVoteCode_(token);
  const before=ss.getSheetByName('Avaliacoes').getLastRow();
  assert.throws(()=>context.submitVote(payload('req_closed_123456789012345')), /VOTACAO_FECHADA/);
  assert.equal(ss.getSheetByName('Avaliacoes').getLastRow(),before);
});

test('Ranking ordena médias e desempata por título, ocultando amostra insuficiente',()=>{
  const {context,ss}=makeRuntime();
  const votes=ss.getSheetByName('Avaliacoes');
  for(const [id,score,count] of [['EXT-001',4,5],['EXT-002',4,5],['EXT-003',5,5],['EXT-004',5,4]]){
    for(let i=0;i<count;i++) votes.appendRow([id+i,'synthetic',id,score,score,score,score,1,new Date(),'VALIDO']);
  }
  const items=context.getPublicRanking('Mostra de Extensão').items;
  assert.equal(items[0].id,'EXT-003');
  assert.equal(items[0].media,5);
  assert.equal(items[0].posicao,1);
  assert.equal(items[1].id,'EXT-001');
  assert.equal(items[2].id,'EXT-002');
  assert.equal(items[1].media,4);
  assert.equal(items[1].posicao,2);
  assert.equal(items[2].posicao,3);
  assert.equal(items.find(p=>p.id==='EXT-004').posicao,null);
});

test('ranking usa uma única leitura da configuração e reaproveita o cache',()=>{
  const {context,ss}=makeRuntime();
  const config=ss.getSheetByName('Configuracao');
  const original=config.getRange.bind(config);
  let reads=0;
  config.getRange=(...args)=>{reads++;return original(...args);};
  const ranking=context.getPublicRanking('Mostra Nacional');
  assert.equal(ranking.items.length,24);
  assert.equal(ranking.minimum,5);
  assert.equal(reads,1);
  assert.equal(context.getPublicRanking('Mostra Nacional').items.length,24);
  assert.equal(reads,1);
});

test('jornada persistente bloqueia projeto externo e recupera progresso',()=>{
 const {context,ss}=makeRuntime();
 context.registerVoteCode_(token);
 const a=context.journey_({codigo:token});
 assert.equal(a.items.length,5);
 const b=context.journey_({codigo:token});
 assert.equal(JSON.stringify(a),JSON.stringify(b));
 const outside=context.getUiBootstrap().projects.find(p=>!a.items.some(x=>x.id===p.id)).id;
 assert.throws(()=>context.submitVote(payload('req_outside_123456789012',outside)),/PROJETO_NAO_ATRIBUIDO/);
 context.submitVote(payload('req_inside_123456789012',a.next));
 assert.equal(context.journey_({codigo:token}).items.filter(x=>x.completed).length,1);
 assert.equal(ss.getSheetByName('Atribuicoes').getLastRow(),6);
});
test('admin exige segredo independente',()=>{
 const {context,props}=makeRuntime();
 assert.throws(()=>context.adminOverview_({codigo:token}),/NAO_AUTORIZADO/);
 props.set('AVALIA_ADMIN_SECRET','QA-ADMIN-SINTETICO-12345678901234567890');
 assert.equal(context.adminOverview_({codigo:'QA-ADMIN-SINTETICO-12345678901234567890'}).items.length,46);
});

test('admin altera quota e substitui somente projeto pendente',()=>{
 const {context,props}=makeRuntime();
 const codigo='QA-ADMIN-SINTETICO-12345678901234567890';
 props.set('AVALIA_ADMIN_SECRET',codigo);
 context.adminManage_({codigo,operacao:'configurar',quantidade:3});
 context.registerVoteCode_(token);
 const a=context.journey_({codigo:token});
 assert.equal(a.items.length,3);
 const anterior=a.items[0].id;
 const novo=context.getUiBootstrap().projects.find(p=>!a.items.some(x=>x.id===p.id)).id;
 context.adminManage_({codigo,operacao:'substituir',avaliador:token,anterior,novo});
 const b=context.journey_({codigo:token});
 assert.ok(b.items.some(x=>x.id===novo));
 assert.ok(!b.items.some(x=>x.id===anterior));
 context.submitVote(payload('req_admin_test_123456789',novo));
 assert.throws(()=>context.adminManage_({codigo,operacao:'substituir',avaliador:token,anterior:novo,novo:anterior}),/REQUISICAO_INVALIDA/);
 assert.throws(()=>context.adminManage_({codigo:'invalid',operacao:'configurar',quantidade:4}),/NAO_AUTORIZADO/);
});

 test('ranking comparativo mantém quatro médias distintas e exclui amostra insuficiente',()=>{
 const {context,ss}=makeRuntime();
 const votes=ss.getSheetByName('Avaliacoes');
 for(const [id,notes,count] of [['EXT-001',[5,4,5,4],5],['EXT-002',[3,4,3,4],5],['EXT-003',[5,5,5,5],4]]){
 for(let i=0;i<count;i++)votes.appendRow([id+i,'qa-fixture-'+i,id,...notes,1,new Date(),'VALIDO']);
 }
 const items=context.getPublicRanking('Mostra de Extensão').items;
 assert.equal(items[0].id,'EXT-001');assert.equal(items[1].id,'EXT-002');
 assert.deepEqual(Array.from(items[0].criterios),[5,4,5,4]);
 assert.deepEqual(Array.from(items[1].criterios),[3,4,3,4]);
 assert.equal(items.find(x=>x.id==='EXT-003').criterios,null);
 });
 test('jornada fechada não cria atribuições para código novo',()=>{
 const {context,ss}=makeRuntime({openVoting:false});context.registerVoteCode_(token);
 const before=ss.getSheetByName('Atribuicoes').getLastRow();
 assert.throws(()=>context.journey_({codigo:token}),/VOTACAO_FECHADA/);
 assert.equal(ss.getSheetByName('Atribuicoes').getLastRow(),before);
 });

test('limite administrativo rejeita tentativas inválidas sem bloquear credencial correta',()=>{
 const {context,props}=makeRuntime();const codigo='QA-ADMIN-SINTETICO-12345678901234567890';props.set('AVALIA_ADMIN_SECRET',codigo);
 for(let i=0;i<10;i++)assert.throws(()=>context.guardAdmin_({codigo:'invalid'}),/NAO_AUTORIZADO/);
 assert.throws(()=>context.guardAdmin_({codigo:'invalid'}),/LIMITE_DE_TAXA_TEMPORARIO/);
 assert.doesNotThrow(()=>context.guardAdmin_({codigo}));
});
test('migração fechada preserva histórico e códigos',()=>{
 const {context,ss}=makeRuntime({openVoting:false});context.registerVoteCode_(token);
 const votes=ss.getSheetByName('Avaliacoes');votes.appendRow(['historico','hash','EXT-001',4,5,4,3,4,new Date(),'VALIDO']);
 const before=JSON.stringify(votes.values),codes=JSON.stringify(ss.getSheetByName('Codigos').values);
 context.configureJourney_();context.configureJourney_();
 assert.equal(JSON.stringify(votes.values),before);assert.equal(JSON.stringify(ss.getSheetByName('Codigos').values),codes);
 assert.equal(ss.getSheetByName('Configuracao').values.filter(r=>r[0]==='PROJETOS_POR_AVALIADOR').length,1);
});

test('emissão oficial exige administrador, gera códigos únicos e armazena somente hash',()=>{
 const {context,ss,props}=makeRuntime();
 const codigo='QA-ADMIN-SINTETICO-12345678901234567890';
 props.set('AVALIA_ADMIN_SECRET',codigo);
 const codes=ss.getSheetByName('Codigos'),votes=ss.getSheetByName('Avaliacoes');
 context.registerVoteCode_(token);
 const before=JSON.stringify(codes.values);
 assert.throws(()=>context.adminManage_({codigo:'invalid',operacao:'emitir_codigo'}),/NAO_AUTORIZADO/);
 assert.equal(JSON.stringify(codes.values),before);
 const a=context.adminManage_({codigo,operacao:'emitir_codigo'}).codigo;
 const b=context.adminManage_({codigo,operacao:'emitir_codigo'}).codigo;
 assert.notEqual(a,b);
 assert.equal(codes.getLastRow(),4);
 assert.equal(codes.values[2][0],context.hashToken_(a));
 assert.equal(JSON.stringify(codes.values).includes(a),false);
 assert.equal(context.journey_({codigo:a}).items.length,5);
 assert.equal(context.journey_({codigo:token}).items.length,5);
 assert.equal(votes.getLastRow(),1);
 assert.throws(()=>context.journey_({codigo:'DEMO-'+crypto.randomUUID()}),/CODIGO_INVALIDO/);
});
