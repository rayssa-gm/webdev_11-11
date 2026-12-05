import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CRITERIA, WEIGHTS, weightedScore, type Project } from './domain';

type Item = {
  id: string;
  titulo: string;
  total: number;
  media: number | null;
  posicao: number | null;
  criterios: number[] | null;
};
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
type Ranking = { minimum: number; items: Item[] };
type Failure = { ok: false; error: string };
type Reply<T> = { ok: true; data: T } | Failure;

const messages: Record<string, string> = {
  PROJETO_NAO_ATRIBUIDO: 'Este projeto não pertence à sua jornada.',
  VOTACAO_FECHADA: 'Votação fechada.',
  VOTO_DUPLICADO: 'Este projeto já foi avaliado com esse código.',
  CODIGO_INVALIDO_OU_DESABILITADO: 'Código inválido ou desabilitado.',
  ID_REQUISICAO_REUTILIZADO: 'Conflito de recibo. Confira os dados antes de tentar novamente.',
  LIMITE_DE_TAXA_TEMPORARIO: 'Muitas avaliações neste momento. Aguarde e tente novamente.',
};
const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function api<T>(url: string, init?: RequestInit): Promise<Reply<T>> {
  const response = await fetch(url, {
    ...init, credentials: 'omit', redirect: 'error', cache: 'no-store',
    signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
  });
  const reply = await response.json();
  if (reply?.ok === false && typeof reply.error === 'string') return reply;
  if (!response.ok || reply?.ok !== true || !reply.data) throw new Error('Resposta inválida');
  return reply;
}

export function GatewayPanel({ url, projectId, modality, projects }: {
  url: string; projectId?: string; modality?: string; projects: Project[];
}) {
  const [contrast,setContrast]=useState(false);
  const [demoActive,setDemoActive]=useState(()=>{try{return !!JSON.parse(sessionStorage.getItem('avalia-demo-v41')||'null')?.code;}catch{return false;}});
  useEffect(()=>{document.documentElement.classList.toggle('avalia-contrast',contrast);return ()=>document.documentElement.classList.remove('avalia-contrast');},[contrast]);
  const base = url.replace(/\/$/, '');
  return <><button type="button" className="button secondary" aria-pressed={contrast} onClick={()=>setContrast(v=>!v)}>Alto contraste</button>{modality
    ? <RankingPanel base={base} modality={modality}/>
    : <><DemoJourney projects={projects} onActive={setDemoActive}/><div hidden={demoActive}><VoteForm base={base} projectId={projectId} projects={projects}/><details><summary>Área da organização</summary><AdminPanel base={base}/></details></div></>}</>;
}

function useGatewayData<T>(url: string) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ data?: T; error?: boolean }>({});
  useEffect(() => {
    const controller = new AbortController();
    api<T>(url, { signal: controller.signal }).then(reply => {
      if (!reply.ok) throw new Error(reply.error);
      if (!controller.signal.aborted) setState({ data: reply.data });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ error: true });
    });
    return () => controller.abort();
  }, [url, attempt]);
  return { ...state, retry: () => { setState({}); setAttempt(value => value + 1); } };
}

function Retry({ onClick }: { onClick: () => void }) {
  return <><p role="status">Serviço indisponível no momento.</p>
    <button className="button secondary" type="button" onClick={onClick}>Tentar novamente</button></>;
}

function RankingPanel({ base, modality }: { base: string; modality: string }) {
  const [query, setQuery] = useState('');
  const [onlyRanked, setOnlyRanked] = useState(false);
  const { data, error, retry } = useGatewayData<Ranking>(
    base + '/ranking?modalidade=' + encodeURIComponent(modality),
  );
  if (error || (data && (!Array.isArray(data.items) || !Number.isInteger(data.minimum)))) {
    return <Retry onClick={retry}/>;
  }
  if (!data) return <p role="status">Carregando resultados…</p>;
  const visible = data.items.filter(item => (!onlyRanked || item.posicao !== null) && normalize(item.id + ' ' + item.titulo).includes(normalize(query)));
  return <>
    <h4>{modality}</h4>
    <div className="rank-summary"><div><strong>{data.items.length}</strong><span>Projetos</span></div><div><strong>{data.items.reduce((n, item) => n + item.total, 0)}</strong><span>Avaliações registradas</span></div><div><strong>{data.items.filter(item => item.posicao !== null).length}</strong><span>Projetos classificados</span></div></div>
    {data.items.every(item => item.posicao === null) && <p className="note">A classificação será exibida quando os projetos atingirem a amostra mínima de {data.minimum} avaliações.</p>}
    <div className="rank-tools"><label>Buscar no ranking<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Título ou código (ex.: NAC-001)"/></label><label className="rank-check"><input type="checkbox" checked={onlyRanked} onChange={e => setOnlyRanked(e.target.checked)}/> Apenas classificados</label><button type="button" className="button secondary" onClick={retry}>Atualizar resultados</button></div>
    <p role="status">{visible.length} de {data.items.length} projetos exibidos</p>
    <button className="button secondary print-ranking" type="button" onClick={() => printRanking(data,modality,visible)}>
      Imprimir relatório
    </button>
    {visible.length === 0 && <p role="status">Nenhum projeto corresponde à busca. <button className="button secondary" onClick={() => {setQuery(''); setOnlyRanked(false);}}>Limpar filtros</button></p>}
    <ul className="gateway-rank">
      {visible.map(item => <li className={item.posicao !== null ? "ranking-rules ranked-item"+(item.posicao<=3?" podium podium-"+item.posicao:"") : "ranking-rules"} key={item.id}>
        {item.posicao!==null&&item.posicao<=3&&<span className="podium-label">{item.posicao}º lugar · Destaque da mostra</span>}<span className="project-id">{item.id}</span><b>{item.posicao !== null ? item.posicao + 'º · ' : ''}{item.titulo}</b>
        <p>{item.total} {item.total === 1 ? 'avaliação' : 'avaliações'} · {item.media === null
          ? 'Aguardando amostra mínima de ' + data.minimum : decimal.format(item.media) + ' / 5'}</p>
        <div className="rank-progress"><progress aria-label={'Avaliações para classificação de ' + item.id} max={data.minimum} value={Math.min(item.total, data.minimum)}/><small>{item.total >= data.minimum ? 'Amostra mínima atingida' : 'Faltam ' + (data.minimum - item.total) + ' avaliações'}</small></div><div className="rank-links"><a className="button secondary" href={'#/projetos/' + item.id}>Ver projeto</a><a className="button primary" href={'#/avaliar/' + item.id}>Avaliar</a></div>
        {item.criterios && <details><summary>Médias por critério</summary>
          <Radar item={item} items={data.items}/><button type="button" className="button secondary" onClick={()=>printProject(item,data.items,modality)}>Imprimir relatório individual / PDF</button><button type="button" className="button secondary" onClick={()=>{const report=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify({projeto:item.id,titulo:item.titulo,modalidade:modality,avaliacoes:item.total,media:item.media,criterios:CRITERIA.map((nome,i)=>({nome,media:item.criterios![i]}))},null,2)],{type:'application/json'}));report.href=url;report.download=item.id+'-relatorio.json';report.click();URL.revokeObjectURL(url);}}>Exportar relatório individual</button>
        </details>}
      </li>)}
    </ul>
  </>;
}

type Journey = { items: {id:string; completed:boolean}[]; next:string|null };

function VoteForm({ base, projectId, projects }: { base: string; projectId?: string; projects: Project[] }) {
  const { data, error, retry } = useGatewayData<{ status: string }>(base + '/bootstrap');
  const [closed, setClosed] = useState(false);
  const [project, setProject] = useState(projectId || '');
  const storageKey = 'avalia-jornada:'+base;
  const [code, setCode] = useState(()=>{try{return sessionStorage.getItem(storageKey)||'';}catch{return '';}});
  const [remember,setRemember]=useState(()=>{try{return !!sessionStorage.getItem(storageKey);}catch{return false;}});
  const [journey, setJourney] = useState<Journey|null>(null);
  const [projectQuery, setProjectQuery] = useState('');
  const [receipt, setReceipt] = useState('');
  const [scores, setScores] = useState([0, 0, 0, 0]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const open = data?.status === 'ABERTA' && !closed;

  async function loadJourney() {
    if(inFlight.current || !open) return;
    inFlight.current=true; setBusy(true); setMessage('');
    try {
      const reply=await api<Journey>(base+'/journey',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({codigo:code.trim()})});
      if(!reply.ok){setMessage(messages[reply.error]||'Não foi possível recuperar sua jornada.');return;}
      if(remember){try{sessionStorage.setItem(storageKey,code.trim());}catch{}}
      setJourney(reply.data);
      setProject(reply.data.items.some(x=>x.id===projectId&&!x.completed)?projectId!:reply.data.next||'');
      setScores([0,0,0,0]);
    } catch {setMessage('Não foi possível recuperar sua jornada. Tente novamente.');}
    finally {inFlight.current=false;setBusy(false);}
  }
  const restored = useRef(false);
  useEffect(()=>{if(open && remember && code.trim().length>=20 && !restored.current){restored.current=true;void loadJourney();}},[open]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !open) return;
    const token = code.trim();
    if (!journey?.items.some(item=>item.id===project&&!item.completed) || !projects.some(item => item.id === project) || token.length < 20 || token.length > 200) {
      setMessage('Selecione um projeto e informe um código de avaliação válido.');
      return;
    }
    try { weightedScore(scores); } catch {
      setMessage('Informe quatro notas inteiras de 1 a 5.');
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setMessage('');
    setReceipt('');
    try {
      const fingerprint = JSON.stringify([project, token, scores]);
      if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() };
      const reply = await api<{ receipt: string; score: number }>(base + '/vote', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_requisicao: request.current.id, id_projeto: project, codigo: token, notas: scores }),
      });
      if (!reply.ok) {
        if (reply.error === 'VOTACAO_FECHADA') setClosed(true);
        setMessage(messages[reply.error] || 'Não foi possível confirmar. Tente novamente com os mesmos dados.');
        return;
      }
      if (reply.data.receipt !== request.current.id || !Number.isFinite(reply.data.score)) {
        throw new Error('Recibo inválido');
      }
      setMessage('Avaliação registrada. Recibo: ' + reply.data.receipt + ' · Nota: ' + decimal.format(reply.data.score));
      setReceipt(reply.data.receipt);
      setJourney(old=>{if(!old)return old;const items=old.items.map(x=>x.id===project?{...x,completed:true}:x);return {items,next:items.find(x=>!x.completed)?.id||null};});
      setProject('');
      setScores([0, 0, 0, 0]);
      request.current = null;
    } catch {
      setMessage('Não foi possível confirmar. Tente novamente com os mesmos dados.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (error) return <Retry onClick={retry}/>;
  return <form className="gateway-form" onSubmit={submit}>
    <p className={open ? "status-open" : "note"} role="status">{data ? open ? 'Votação aberta' : 'Votação fechada' : 'Consultando situação…'}</p>
    <h3>Minha Jornada</h3><p>Seu passaporte científico. Acesse os projetos atribuídos ao seu código.</p>
    <label>Código individual<input type="password" value={code} disabled={busy||!!journey} onChange={e=>setCode(e.target.value)} autoComplete="off" maxLength={200}/></label>
    {!journey && <label><input type="checkbox" checked={remember} onChange={e=>{setRemember(e.target.checked);if(!e.target.checked){try{sessionStorage.removeItem(storageKey);}catch{}}}}/> Lembrar código nesta aba (não use em dispositivo compartilhado)</label>}
    {!journey && <button type="button" className="button primary" disabled={busy||!open||code.trim().length<20} onClick={loadJourney}>Acessar minha jornada</button>}
    {journey && <button type="button" className="button secondary" onClick={async()=>{try{await navigator.clipboard.writeText(code);setMessage("Código copiado. Guarde-o em local privado.");}catch{setMessage("Não foi possível copiar o código.");}}}>Copiar meu código</button>}
    {journey && <section className="journey-passport" aria-label="Passaporte digital"><span className="passport-label">PASSAPORTE CIENTÍFICO</span><p role="status">{journey.items.filter(x=>x.completed).length} de {journey.items.length} avaliações concluídas</p><progress aria-label="Progresso da jornada" max={journey.items.length||1} value={journey.items.filter(x=>x.completed).length}/><details className="journey-list"><summary>Ver todos os projetos atribuídos ({journey.items.length})</summary><ul className="journey-cards">{journey.items.map(x=>{const p=projects.find(p=>p.id===x.id);return <li key={x.id} className={x.completed?"journey-done":"journey-pending"}><div className="journey-meta"><strong>{x.id}</strong><span>{x.completed?"✓ Concluído":"Pendente"}</span></div><strong>{p?.titulo}</strong><small>{p?.data} · {p?.inicio}–{p?.fim} · {p?.local}</small> {!x.completed&&<button type="button" disabled={busy} onClick={()=>{setProject(x.id);setScores([0,0,0,0]);}}>Avaliar</button>}</li>;})}</ul></details>{journey.next&&<div className="journey-next"><small>Próximo projeto recomendado</small><h4>{journey.next} · {projects.find(p=>p.id===journey.next)?.titulo}</h4><p>{projects.find(p=>p.id===journey.next)?.local}</p></div>}{journey.next?<button type="button" disabled={busy} onClick={()=>{setProject(journey.next!);setScores([0,0,0,0]);}}>Próxima avaliação recomendada</button>:<p>Parabéns! Jornada concluída.</p>}</section>}
    <fieldset disabled={busy || !open || !journey || !journey.next}>
      <label>Buscar projeto<input type="search" value={projectQuery} onChange={e => setProjectQuery(e.target.value)} placeholder="Digite o título ou código"/></label>
      <label>Projeto<select required value={project} onChange={e => {setProject(e.target.value);setScores([0,0,0,0]);}}>
        <option value="">Selecione</option>
        {projects.filter(item => journey?.items.some(x=>x.id===item.id&&!x.completed) && (item.id === project || normalize(item.id + ' ' + item.titulo).includes(normalize(projectQuery)))).map(item => <option key={item.id} value={item.id}>{item.id} · {item.titulo}</option>)}
      </select></label>
      <p className="note">Somente projetos atribuídos ao seu código podem ser avaliados.</p>
      <p role="status">{scores.filter(Boolean).length} de 4 critérios preenchidos</p>
      {CRITERIA.map((label, i) => <fieldset className="score-group" key={label}><legend>{label} · {Math.round(WEIGHTS[i]*100)}%</legend><div className="score-options">{[1,2,3,4,5].map(value => <label key={value} className={scores[i] === value ? 'score-selected' : ''}><input type="radio" name={'score-'+i} required checked={scores[i] === value} onChange={() => setScores(old => old.map((score,j) => i === j ? value : score))}/><span>{value}</span></label>)}</div><small>1 — menor nota · 5 — maior nota</small></fieldset>)}
      {scores.every(n => n >= 1 && n <= 5) && <p className="score-preview">Média simples: <strong>{decimal.format(weightedScore(scores))} / 5</strong></p>}
      <button className="button primary" type="submit">{busy ? 'Enviando…' : 'Enviar avaliação'}</button>
    </fieldset>
    <p className={receipt?"digital-receipt":""} role="status">{message}</p>{receipt && <div className="receipt-actions"><a className="button secondary" href="#/ranking">Consultar ranking</a><button type="button" className="button secondary" onClick={() => {setProject(journey?.next||''); setProjectQuery(''); setReceipt(''); setMessage('');}}>Avaliar outro projeto</button></div>}<button type="button" className="button secondary" disabled={busy} onClick={() => {try{sessionStorage.removeItem(storageKey);}catch{}setCode('');setJourney(null);setProject('');setScores([0,0,0,0]);setReceipt('');setMessage('');request.current=null;}}>Limpar código deste formulário</button>
  </form>;
}

function configureReportDocument(d:Document,kind:'ranking'|'project'){
  d.documentElement.lang='pt-BR';
  const style=d.createElement('style');
  style.textContent=`@media screen{*{box-sizing:border-box}html{width:100%;-webkit-text-size-adjust:100%;text-size-adjust:100%}body{width:100%;margin:0 auto;padding:clamp(16px,4vw,32px);font:16px/1.5 system-ui,sans-serif}h1{font-size:clamp(22px,5vw,28px);line-height:1.2}h2{font-size:clamp(17px,4vw,22px);overflow-wrap:break-word}small{display:block;margin:16px 0;font-size:13px}button{display:block;width:100%;min-height:48px;background:#073f32;color:white;border:0;border-radius:12px;font:600 16px system-ui;padding:12px;margin:20px 0}button:focus-visible{outline:3px solid #0891b2;outline-offset:3px}}
  @media screen and (max-width:600px){table,tbody{display:block;width:100%}thead{display:none}tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;border:1px solid #b8c9c0;border-radius:12px;padding:12px;margin:12px 0}tr:has(th){display:none}td{display:block;width:auto!important;min-width:0;border:0;padding:4px;font-size:14px;overflow-wrap:break-word}td::before{content:attr(data-label);display:block;font-size:12px;font-weight:700;color:#465b50} ${kind==='ranking'?'td:nth-child(3){grid-column:1/-1;grid-row:1;font-weight:700}':'td:first-child{grid-column:1/-1;font-weight:700}'}}
  @media print{@page{size:A4;margin:15mm}body{margin:0;padding:0;max-width:none}button{display:none!important}tr{break-inside:avoid}}`;
  d.head.append(style);
}

function printRanking(data:Ranking,modality:string,visible:Item[]){
  const win=window.open('','_blank');
  if(!win){window.alert('Permita a abertura de uma nova janela para imprimir o relatório.');return;}
  win.opener=null;
  const d=win.document;
  d.open();
  d.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body></html>');
  d.close();
  d.title='Universo IF Avalia — Ranking';
  const style=d.createElement('style');
  style.textContent='@page{size:A4;margin:15mm}body{font:14px system-ui;color:#173b34;margin:24px auto;padding:0 16px;max-width:900px}h1{font-size:26px;margin-bottom:4px}h2{font-size:18px}header{border-bottom:3px solid #087a55;padding-bottom:12px}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px}th,td{padding:8px 5px;border-bottom:1px solid #b8c9c0;text-align:left;overflow-wrap:break-word;vertical-align:top}th:nth-child(3){width:48%}th:nth-child(1){width:9%}th:nth-child(2){width:15%}thead{display:table-header-group}tr{break-inside:avoid}button{padding:12px;margin:16px 0}small{display:block;margin-top:16px}@media print{button{display:none}body{margin:0;padding:0;max-width:none}}';
  d.head.append(style);
  configureReportDocument(d,'ranking');
  const add=(tag:string,value:string,parent:HTMLElement=d.body)=>{const el=d.createElement(tag);el.textContent=value;parent.append(el);return el;};
  const header=add('header','');add('h1','Universo IF Avalia',header);add('h2','Relatório de classificação · '+modality,header);
  add('p',data.items.length+' projetos · '+data.items.reduce((n,x)=>n+x.total,0)+' avaliações · '+data.items.filter(x=>x.posicao!==null).length+' classificados');
  add('p','Exibidos: '+visible.length+' de '+data.items.length+' projetos. Amostra mínima: '+data.minimum+' avaliações válidas.');
  const table=d.createElement('table');d.body.append(table);
  const head=d.createElement('thead');table.append(head);const hr=d.createElement('tr');head.append(hr);
  ['Posição','Código','Projeto','Avaliações','Média / 5'].forEach(v=>add('th',v,hr));
  const body=d.createElement('tbody');table.append(body);
  visible.forEach(x=>{const tr=d.createElement('tr');body.append(tr);[x.posicao===null?'—':x.posicao+'º',x.id,x.titulo,String(x.total),x.media===null?'Aguardando':decimal.format(x.media)].forEach((v,i)=>{add('td',v,tr).dataset.label=['Posição','Código','Projeto','Avaliações','Média / 5'][i];});});
  add('small','Média aritmética simples dos quatro critérios. Empates por título e ID. Avaliação acadêmica de caráter educativo e indicativo.');
  const button=add('button','Imprimir / salvar como PDF');button.addEventListener('click',()=>win.print());
}

function printProject(item:Item,items:Item[],modality:string){
  const win=window.open('','_blank');
  if(!win){window.alert('Permita a abertura de uma nova janela para imprimir o relatório.');return;}
  win.opener=null;
  const d=win.document;
  d.open();
  d.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body></html>');
  d.close();
  d.title=item.id+' — Relatório individual';
  const style=d.createElement('style');
  style.textContent='body{font:16px system-ui;color:#103b32;max-width:800px;margin:40px auto;padding:24px}table{border-collapse:collapse;width:100%}th,td{padding:12px;border:1px solid #b8c9c0;text-align:left}h1{font-size:28px}small{color:#465b50}@media print{button{display:none}}';
  d.head.append(style);
  configureReportDocument(d,'project');
  const add=(tag:string,value:string,parent:HTMLElement=d.body)=>{const el=d.createElement(tag);el.textContent=value;parent.append(el);return el;};
  add('h1','Universo IF Avalia — Relatório individual');
  add('h2',item.id+' · '+item.titulo);
  add('p',modality+' · '+item.total+' avaliações · Média '+decimal.format(item.media??0)+' / 5');
  const eligible=items.filter(x=>x.posicao!==null&&x.criterios?.length===4);
  const leader=eligible.find(x=>x.posicao===1);
  const table=d.createElement('table');d.body.append(table);
  const row=(values:string[],header=false)=>{const tr=d.createElement('tr');table.append(tr);values.forEach((v,i)=>{const cell=add(header?'th':'td',v,tr);if(!header)cell.dataset.label=['Critério','Projeto','Líder','Média da modalidade'][i];});};
  row(['Critério','Projeto','Líder','Média da modalidade'],true);
  CRITERIA.forEach((name,i)=>row([name,decimal.format(item.criterios![i]),leader?.criterios?decimal.format(leader.criterios[i]):'—',eligible.length?decimal.format(eligible.reduce((n,x)=>n+x.criterios![i],0)/eligible.length):'—']));
  add('p','Comparação baseada em '+eligible.length+' projetos classificados, com peso igual por projeto.');
  if(eligible.length<2)add('p','A comparação ficará mais informativa quando outros projetos atingirem a amostra mínima.');
  add('small','Avaliação acadêmica de caráter educativo e indicativo.');
  const button=add('button','Imprimir / salvar como PDF');button.addEventListener('click',()=>win.print());
}

function Radar({item,items}:{item:Item;items:Item[]}) {
  const [leaderOn,setLeaderOn]=useState(true);
  const [meanOn,setMeanOn]=useState(true);
  const eligible=items.filter(x=>x.posicao!==null&&x.criterios?.length===4);
  const leader=eligible.find(x=>x.posicao===1);
  const own=item.criterios!;
  const mean=own.map((_,i)=>eligible.reduce((sum,x)=>sum+x.criterios![i],0)/Math.max(1,eligible.length));
  const point=(i:number,n:number)=>[150+Math.sin(i*Math.PI/2)*n*20,150-Math.cos(i*Math.PI/2)*n*20].join(',');
  const polygon=(v:number[])=>v.map((n,i)=>point(i,n)).join(' ');
  const best=own.map((n,i)=>n-mean[i]).reduce((a,b,i,arr)=>b>arr[a]?i:a,0);
  const gap=own.map((n,i)=>(leader?.criterios?.[i]??n)-n);
  const improvement=gap.reduce((a,b,i,arr)=>b>arr[a]?i:a,0);
  return <section className="radar-panel" aria-label="Diagnóstico comparativo">
    <h4 className="radar-heading">Radar de desempenho</h4>
    <svg viewBox="0 0 300 300" width="100%" style={{maxWidth:360}} role="img" aria-label="Radar de quatro critérios; valores detalhados nos cartões abaixo">
      {[1,2,3,4,5].map(n=><polygon key={n} points={polygon([n,n,n,n])} fill="none" stroke="currentColor" opacity=".25"/>)}
      <path d="M150 50V250 M50 150H250" stroke="currentColor" opacity=".3"/>
      {meanOn&&<polygon points={polygon(mean)} fill="#7188b5" fillOpacity=".12" stroke="#7188b5" strokeDasharray="5 3" strokeWidth="2"/>}
      {leaderOn&&leader?.criterios&&<polygon points={polygon(leader.criterios)} fill="#b8860b" fillOpacity=".12" stroke="#b8860b" strokeWidth="2"/>}
      <polygon points={polygon(own)} fill="#16865c" fillOpacity=".2" stroke="#16865c" strokeWidth="3"/>
      {['1','2','3','4'].map((x,i)=><text key={x} x={150+Math.sin(i*Math.PI/2)*120} y={154-Math.cos(i*Math.PI/2)*120} textAnchor="middle" fill="currentColor">{x}</text>)}
    </svg>
    <p>Verde: projeto · Dourado: líder · Azul tracejado: média</p>
    <label><input type="checkbox" checked={leaderOn} onChange={e=>setLeaderOn(e.target.checked)}/> Primeiro colocado</label>
    <label><input type="checkbox" checked={meanOn} onChange={e=>setMeanOn(e.target.checked)}/> Média da modalidade</label>
    <p>Média dos {eligible.length} projetos classificados, com peso igual por projeto.</p>
    <div className="radar-values">{CRITERIA.map((label,i)=><section key={label} className="radar-value"><h5>{i+1}. {label}</h5><dl><div><dt>Projeto</dt><dd>{decimal.format(own[i])}</dd></div><div><dt>Líder</dt><dd>{leader?.criterios?decimal.format(leader.criterios[i]):'—'}</dd></div><div><dt>Média</dt><dd>{decimal.format(mean[i])}</dd></div></dl></section>)}</div>
    {eligible.length>1&&<><p>{own[best]>mean[best]?`Maior diferença favorável em relação à média: ${CRITERIA[best]} (+${decimal.format(own[best]-mean[best])}).`:'Nenhum critério está acima da média da modalidade.'}</p>{gap[improvement]>0&&<p>Maior oportunidade em relação ao líder: {CRITERIA[improvement]} ({decimal.format(gap[improvement])} ponto(s)).</p>}</>}
    {eligible.length<=1&&<p>A comparação ficará mais informativa quando outros projetos atingirem a amostra mínima.</p>}
  </section>;
}

type AdminData={minimum:number;total:number;ativos:number;cobertura:number;items:{id:string;titulo:string;modalidade:string;total:number;pendentes:number}[]};
function AdminPanel({base}:{base:string}){
  const [secret,setSecret]=useState('');
  const [data,setData]=useState<AdminData|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [evaluator,setEvaluator]=useState('');
  const [previous,setPrevious]=useState('');
  const [nextProject,setNextProject]=useState('');
  const [quota,setQuota]=useState('5');
  const [issued,setIssued]=useState('');
  async function issue(){
    if(busy||secret.length<32)return;
    setBusy(true);setIssued('');setMessage('');
    try{const result=await api<{codigo:string}>(base+'/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({codigo:secret,operacao:'emitir_codigo'})});if(!result.ok||typeof result.data.codigo!=='string'){setMessage('Emissão recusada ou indisponível.');return;}setIssued(result.data.codigo);setMessage('Código oficial emitido. Entregue-o privadamente ao avaliador.');}catch{setMessage('Não foi possível confirmar a emissão.');}finally{setBusy(false);setSecret('');}
  }
  async function manage(operation:'configurar'|'substituir'){
    setBusy(true);setMessage('');
    try{
      const result=await api<AdminData>(base+'/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({codigo:secret,operacao:operation,avaliador:evaluator,anterior:previous,novo:nextProject,quantidade:Number(quota)})});
      if(!result.ok){setMessage('Alteração recusada. Confira a credencial e os dados.');return;}
      setData(result.data);setMessage('Alteração registrada.');
    }catch{setMessage('Não foi possível confirmar a alteração. Consulte novamente antes de repetir.');}
    finally{setBusy(false);setSecret('');setEvaluator('');}
  }
  async function load(){
    setBusy(true);setData(null);setMessage('');
    try{
      const result=await api<AdminData>(base+'/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({codigo:secret})});
      if(!result.ok){setMessage('Acesso não autorizado ou serviço indisponível.');return;}
      setData(result.data);
    }catch{setMessage('Não foi possível consultar os indicadores.');}
    finally{setBusy(false);setSecret('');}
  }
  function download(){
    if(!data)return;
    const cell=(v:string|number)=>'"'+String(v).replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
    const csv=[['Projeto','Título','Modalidade','Avaliações válidas','Atribuições pendentes'],...data.items.map(p=>[p.id,p.titulo,p.modalidade,p.total,p.pendentes])].map(row=>row.map(cell).join(';')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='universo-if-cobertura.csv';a.click();URL.revokeObjectURL(url);
  }
  return <section className="admin-intelligence" aria-label="Central de inteligência do evento">
    <h3>Central de inteligência do evento</h3>
    {!data&&<><label>Credencial administrativa<input type="password" autoComplete="off" value={secret} disabled={busy} onChange={e=>setSecret(e.target.value)}/></label><button type="button" disabled={busy||secret.length<32} onClick={load}>Consultar indicadores</button></>}
    <p role="status">{message}</p>
    {data&&<><div className="rank-summary"><div><strong>{data.total}</strong><span>Avaliações válidas</span></div><div><strong>{data.ativos}</strong><span>Avaliadores ativos</span></div><div><strong>{data.cobertura}/{data.items.length}</strong><span>Projetos com amostra mínima</span></div></div>
    <p>{data.items.reduce((n,p)=>n+p.pendentes,0)} atribuições pendentes</p>
    <details><summary>Gerenciar atribuições</summary>
    <label>Credencial administrativa<input type="password" autoComplete="off" value={secret} onChange={e=>setSecret(e.target.value)}/></label>
    <button type="button" disabled={busy||secret.length<32} onClick={issue}>Gerar código oficial</button>{issued&&<div><label>Código emitido<input readOnly value={issued}/></label><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(issued);setMessage("Código copiado.");}catch{setMessage("Copie o código manualmente.");}}}>Copiar código emitido</button><button type="button" onClick={()=>setIssued("")}>Ocultar código</button></div>}
    <label>Projetos por novo avaliador<input type="number" min="1" max={data.items.length} value={quota} onChange={e=>setQuota(e.target.value)}/></label>
    <button type="button" disabled={busy||secret.length<32||!Number.isInteger(Number(quota))||Number(quota)<1||Number(quota)>data.items.length} onClick={()=>manage('configurar')}>Salvar quantidade</button>
    <label>Código do avaliador<input type="password" autoComplete="off" value={evaluator} onChange={e=>setEvaluator(e.target.value)}/></label>
    <label>Projeto pendente a substituir<select value={previous} onChange={e=>setPrevious(e.target.value)}><option value="">Selecione</option>{data.items.map(p=><option key={p.id} value={p.id}>{p.id} · {p.titulo}</option>)}</select></label>
    <label>Novo projeto<select value={nextProject} onChange={e=>setNextProject(e.target.value)}><option value="">Selecione</option>{data.items.filter(p=>p.id!==previous).map(p=><option key={p.id} value={p.id}>{p.id} · {p.titulo}</option>)}</select></label>
    <button type="button" disabled={busy||secret.length<32||evaluator.length<20||!previous||!nextProject||previous===nextProject} onClick={()=>manage('substituir')}>Substituir atribuição pendente</button></details>
    <button type="button" onClick={download}>Exportar cobertura (CSV)</button><button type="button" onClick={()=>{setData(null);setSecret('');setEvaluator('');setIssued('');}}>Encerrar consulta</button>
    <div style={{overflowX:'auto'}}><table><thead><tr><th>Projeto</th><th>Avaliações</th><th>Pendentes</th><th>Cobertura</th></tr></thead><tbody>{data.items.map(p=><tr key={p.id}><th scope="row">{p.id} · {p.titulo}</th><td>{p.total}</td><td>{p.pendentes}</td><td><progress aria-label={'Cobertura '+p.id} max={data.minimum} value={Math.min(p.total,data.minimum)}/></td></tr>)}</tbody></table></div></>}
  </section>;
}

/** Demonstração exclusivamente local: nunca chama o gateway ou grava na planilha. */
function demoId(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
}
function DemoJourney({projects,onActive}:{projects:Project[];onActive:(active:boolean)=>void}) {
  const [saved]=useState(()=>{try{const x=JSON.parse(sessionStorage.getItem('avalia-demo-v41')||'null');if(x && typeof x.code==='string' && x.code.startsWith('DEMO-') && x.done && typeof x.done==='object')return x as {code:string;done:Record<string,number[]>};}catch{}return null;});
  const [active,setActive]=useState(!!saved);
  useEffect(()=>{onActive(active);},[active,onActive]);
  const [code,setCode]=useState(saved?.code||'');
  const [done,setDone]=useState<Record<string,number[]>>(saved?.done||{});
  useEffect(()=>{try{if(active)sessionStorage.setItem('avalia-demo-v41',JSON.stringify({code,done}));else sessionStorage.removeItem('avalia-demo-v41');}catch{}},[active,code,done]);
  const [scores,setScores]=useState([0,0,0,0]);
  const [receipt,setReceipt]=useState('');
  const assigned=projects.slice(0,5);
  const next=assigned.find(p=>!done[p.id]);
  function start(){
    setCode('DEMO-'+demoId());setDone({});setScores([0,0,0,0]);setReceipt('');setActive(true);
  }
  const examples:Item[]= [
    {id:'DEMO-A',titulo:'Projeto fictício A',total:5,media:4.5,posicao:1,criterios:[5,4,5,4]},
    {id:'DEMO-B',titulo:'Projeto fictício B',total:5,media:3.75,posicao:2,criterios:[4,4,3,4]}
  ];
  return <section className="journey-passport demo-passport" aria-label="Demonstração interativa">
    <span className="demo-label">LABORATÓRIO INTERATIVO · SIMULAÇÃO</span><h3>Experimente sem código oficial</h3>
    <p>Ambiente de demonstração: notas, recibos e resultados simulados não alteram a avaliação oficial.</p>
    {!active?<button type="button" className="button primary" onClick={start}>Iniciar demonstração</button>:<>
      <p className="demo-code"><strong>Código automático de demonstração:</strong> <code title={code}>{code.length>18?code.slice(0,13)+'…'+code.slice(-4):code}</code></p><button type="button" className="button secondary" onClick={()=>{if(!navigator.clipboard){setReceipt("Código completo: "+code+"");return;}void navigator.clipboard.writeText(code).then(()=>setReceipt("Código demonstrativo copiado.")).catch(()=>setReceipt("Não foi possível copiar."));}}>Copiar código demonstrativo</button>
      <p role="status">{Object.keys(done).length} de {assigned.length} avaliações simuladas</p>
      <progress aria-label="Progresso da demonstração" max={assigned.length||1} value={Object.keys(done).length}/>
      <details className="journey-list"><summary>Ver todos os projetos da jornada ({assigned.length})</summary><ul className="journey-cards">{assigned.map(p=><li key={p.id} className={done[p.id]?'journey-done':'journey-pending'}><div className="journey-meta"><strong>{p.id}</strong><span>{done[p.id]?'Concluído':p.id===next?.id?'Próximo':'Pendente'}</span></div><strong>{p.titulo}</strong></li>)}</ul></details>
      {next?<><div className="journey-next"><small>Próximo projeto recomendado</small><h4>{next.id} · {next.titulo}</h4><p>{next.local}</p></div>{CRITERIA.map((label,i)=><fieldset className="score-group" key={label}><legend>{label} · 25%</legend><div className="score-options">{[1,2,3,4,5].map(n=><label key={n} className={scores[i]===n?'score-selected':''}><input type="radio" name={'demo-'+i} checked={scores[i]===n} onChange={()=>setScores(old=>old.map((v,j)=>i===j?n:v))}/><span>{n}</span></label>)}</div></fieldset>)}{scores.every(n=>n>=1&&n<=5)&&<p className="score-preview" role="status">Média simulada: <strong>{decimal.format(weightedScore(scores))} / 5</strong></p>}<button type="button" className="button primary" disabled={scores.some(n=>!n)} onClick={()=>{setDone(old=>({...old,[next.id]:scores}));setReceipt('Recibo simulado: '+demoId()+' · Média '+decimal.format(weightedScore(scores)));setScores([0,0,0,0]);}}>Simular avaliação</button></>:<p>Jornada de demonstração concluída!</p>}
      <p className={receipt?"digital-receipt":""} role="status">{receipt}</p>
      <details><summary>Explorar radar comparativo (dados fictícios)</summary><Radar item={examples[1]} items={examples}/></details>
      <details className="admin-intelligence"><summary>Conhecer a central administrativa (simulação)</summary><p>Indicadores exclusivamente desta demonstração. Nenhum dado oficial é consultado.</p><div className="rank-summary"><div><strong>{Object.keys(done).length}</strong><span>Avaliações simuladas</span></div><div><strong>{assigned.length-Object.keys(done).length}</strong><span>Pendentes</span></div><div><strong>1</strong><span>Avaliador simulado</span></div></div><table><thead><tr><th>Projeto</th><th>Estado</th><th>Média simulada</th></tr></thead><tbody>{assigned.map(p=><tr key={p.id}><th scope="row">{p.id}</th><td>{done[p.id]?"Concluído":"Pendente"}</td><td>{done[p.id]?decimal.format(weightedScore(done[p.id])):"—"}</td></tr>)}</tbody></table></details>
      <button type="button" className="button secondary" onClick={()=>{setActive(false);setCode('');setDone({});setReceipt('');}}>Encerrar demonstração</button>
    </>}
  </section>;
}
