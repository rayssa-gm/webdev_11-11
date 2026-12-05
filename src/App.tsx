import { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, ArrowUpRight, BookOpen, CalendarDays, Filter, GraduationCap, PlayCircle, Search, Star, Trophy } from 'lucide-react';
import catalog from './catalogo.json';
import { CRITERIA, WEIGHTS, filterProjects, formatDate, type Project } from './domain';

import { GatewayPanel } from './GatewayPanel';
const gatewayUrl = import.meta.env.VITE_AVALIA_GATEWAY_URL as string | undefined;
type View = 'projetos' | 'avaliar' | 'ranking';
const projects = (catalog as { projetos: Project[] }).projetos;
const eventLabel = import.meta.env.VITE_EVENT_LABEL || 'IFMA 2026.2';
const eventHeading = import.meta.env.VITE_EVENT_HEADING || 'IFMA · MOSTRA NACIONAL E DE EXTENSÃO';
const days = [...new Set(projects.map(p=>p.data))].sort();
const modalities = [...new Set(projects.map(p=>p.modalidade))];
const views: { id: View; label: string; icon: typeof BookOpen }[] = [
  { id: 'projetos', label: 'Projetos', icon: BookOpen },
  { id: 'avaliar', label: 'Avaliar', icon: Star },
  { id: 'ranking', label: 'Ranking', icon: Trophy },
];
function App() {
  const [view, setView] = useState<View>('projetos');
  const [selected, setSelected] = useState<Project | null>(null);
  const [query, setQuery] = useState('');
  const [modality, setModality] = useState('');
  const [area, setArea] = useState('');
  const [day, setDay] = useState('');
  const [rankMode, setRankMode] = useState('Mostra Nacional');
  const areas = useMemo(() => [...new Set(projects.map(p => p.area_tematica))].sort((a,b)=>a.localeCompare(b,'pt-BR')), []);
  const filtered = useMemo(() => filterProjects(projects, query, modality, area, day), [query, modality, area, day]);
  useEffect(() => {
    const readHash = () => {
      const hash = location.hash.replace(/^#\/?/, '');
      const [route, id] = hash.split('/');
      if (route === 'avaliar' || route === 'ranking' || route === 'projetos') setView(route);
      if (id) setSelected(projects.find(p => p.id === id) ?? null);
      else setSelected(null);
      window.scrollTo({top:0});
    };
    window.addEventListener('hashchange', readHash); readHash();
    return () => window.removeEventListener('hashchange', readHash);
  }, []);
  function navigate(next: View, project?: Project) {
    setView(next); setSelected(project ?? null);
    location.hash = project ? `/${next}/${project.id}` : `/${next}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#/projetos" onClick={() => navigate('projetos')} aria-label="Universo IF Avalia, início">
        <span className="brand-mark"><GraduationCap size={25}/></span><span><strong>Universo IF</strong><small>AVALIA · {eventLabel}</small></span>
      </a>
      <span className="prototype">AVALIAÇÃO ACADÊMICA</span>
    </header>
    <main className="main-content">
      {view === "projetos" && !selected && <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">{eventHeading}</span>
          <h1>Conheça ideias.<br/><em>Valorize projetos.</em></h1>
          <p>Explore o festival de ciência do IFMA. Descubra trabalhos, participe da avaliação e valorize o conhecimento.</p>
          <div className="hero-actions"><button className="button hero-primary" onClick={()=>navigate("avaliar")}>Avaliar projeto <ArrowUpRight size={17}/></button><button className="button hero-secondary" onClick={()=>navigate("ranking")}>Ver resultados <Trophy size={17}/></button><button className="button hero-demo" onClick={()=>{navigate('avaliar');requestAnimationFrame(()=>document.querySelector('.demo-passport')?.scrollIntoView({block:'start'}));}}>Experimentar demonstração <PlayCircle size={17}/></button></div><div className="hero-stats"><div><b>{projects.length}</b><span>projetos</span></div><div><b>{String(modalities.length).padStart(2,'0')}</b><span>mostras</span></div><div><b>04</b><span>critérios</span></div></div>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="art-center"><GraduationCap size={76}/><span>IF</span></div><div className="floating f-one">25%</div><div className="floating f-two">25%</div><div className="floating f-three">25%</div><div className="floating f-four">25%</div></div>
      </section>}
      <nav className="tabs" aria-label="Navegação principal">
        {views.map(({id,label,icon:Icon}) => <button key={id} className={view===id?'tab active':'tab'} onClick={()=>navigate(id)} aria-current={view===id?'page':undefined}><Icon size={18}/>{label}</button>)}
      </nav>
      {view === 'projetos' && <section className="section">
        {selected ? <ProjectDetails project={selected} onBack={()=>navigate('projetos')} onRate={()=>navigate('avaliar',selected)} /> : <>
          <div className="section-heading"><div><span className="eyebrow">CATÁLOGO COMPLETO</span><h2>Projetos em destaque</h2><p>Encontre trabalhos por título, área temática, modalidade ou dia.</p></div><span className="result-count">{filtered.length} de {projects.length}</span></div>
          <div className="quick-filters" role="group" aria-label="Filtro rápido por modalidade">{[["","Todas"],["Mostra Nacional","Nacional"],["Mostra de Extensão","Extensão"]].map(([value,label])=><button key={label} type="button" aria-pressed={modality===value} onClick={()=>setModality(value)}>{label}</button>)}</div><div className="filters">
            <label className="search-field"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar pelo título..." aria-label="Buscar pelo título"/></label>
            <label><span>Modalidade</span><select value={modality} onChange={e=>setModality(e.target.value)}><option value="">Todas</option><option>Mostra Nacional</option><option>Mostra de Extensão</option></select></label>
            <label><span>Área temática</span><select value={area} onChange={e=>setArea(e.target.value)}><option value="">Todas as áreas</option>{areas.map(a=><option key={a}>{a}</option>)}</select></label>
            <label><span>Dia</span><select value={day} onChange={e=>setDay(e.target.value)}><option value="">Todos</option>{days.map(d=><option key={d} value={d}>{formatDate(d)}</option>)}</select></label>
          </div>
          {filtered.length ? <div className="project-grid">{filtered.map(p=><ProjectCard key={p.id} project={p} onClick={()=>navigate('projetos',p)}/>)}</div> : <div className="empty"><Filter size={28}/><h3>Nenhum projeto encontrado</h3><p>Tente alterar os filtros ou a busca.</p><button className="button secondary" onClick={()=>{setQuery('');setModality('');setArea('');setDay('')}}>Limpar filtros</button></div>}
        </>}
      </section>}
      {view === 'avaliar' && <section className="section"><div className="section-heading"><div><span className="eyebrow">PARTICIPE</span><h2>Avalie um projeto</h2></div></div>
        {selected && <div className="selected-project"><span>PROJETO SELECIONADO</span><b>{selected.titulo}</b><small>{selected.id} · {selected.modalidade}</small></div>}
        <div className="service-card vote-card"><div className="service-icon"><Star size={26}/></div><div><h3>Formulário de avaliação</h3>{gatewayUrl ? <GatewayPanel key={selected?.id || 'vote'} url={gatewayUrl} projectId={selected?.id} projects={projects}/> : <p role="status">Serviço de avaliação indisponível.</p>}</div></div>
        <div className="criteria-list">{CRITERIA.map((c,i)=><div key={c}><span>{i+1}. {c}</span><b>{Math.round(WEIGHTS[i]*100)}%</b></div>)}</div>
        <p className="note">Modelo B: um mesmo código pode avaliar projetos diferentes, mas não pode avaliar o mesmo projeto duas vezes. O código é um token ao portador, não identifica uma pessoa.</p>
      </section>}
      {view === 'ranking' && <section className="section"><div className="section-heading"><div><span className="eyebrow">RESULTADOS INDICATIVOS</span><h2>Ranking das mostras</h2><p>Classificação independente por modalidade, sem misturar os resultados.</p></div></div>
        <div className="rank-switch">{['Mostra Nacional','Mostra de Extensão'].map(m=><button key={m} aria-pressed={rankMode===m} className={rankMode===m?'selected':''} onClick={()=>setRankMode(m)}>{m}</button>)}</div>
        <div className="service-card ranking-card"><div className="service-icon"><Trophy size={26}/></div><div><h3>Consultar resultados atualizados</h3><p>O ranking público é calculado no servidor e exibe apenas agregados. Projetos com menos de cinco avaliações aguardam amostra mínima.</p>{gatewayUrl ? <GatewayPanel key={rankMode} url={gatewayUrl} modality={rankMode} projects={projects}/> : <p role="status">Ranking indisponível.</p>}</div></div>
        <div className="ranking-rules"><b>Como a classificação funciona</b><p>Média aritmética simples: soma das quatro notas dividida por quatro. Cada critério vale 25%. Empates são ordenados pelo título e, depois, pelo ID. A posição só aparece a partir de cinco avaliações válidas.</p></div>
      </section>}
    </main>
    <footer><div><b>Universo IF Avalia</b><span>Participação popular educativa · {eventLabel}</span></div><p>Avaliação popular de caráter educativo e indicativo; não substitui o julgamento oficial do evento.</p></footer>
    <nav className="mobile-nav" aria-label="Navegação inferior">{views.map(({id,label,icon:Icon})=><button key={id} className={view===id?'active':''} aria-current={view===id?'page':undefined} onClick={()=>navigate(id)}><Icon size={20}/><span>{label}</span></button>)}</nav>
  </div>;
}
function ProjectCard({project:p,onClick}:{project:Project;onClick:()=>void}) {
  return <button className="project-card" onClick={onClick}><div className="card-top"><span className={p.modalidade==='Mostra Nacional'?'tag national':'tag extension'}>{p.modalidade}</span><span className="project-id">{p.id}</span></div><h3>{p.titulo}</h3><p className="area">{p.area_tematica}</p><div className="card-meta"><span><CalendarDays size={15}/>{formatDate(p.data)}</span><span>{p.inicio}–{p.fim}</span></div><div className="card-bottom"><span>{p.local} · {p.formato}</span><span className="card-action">Ver detalhes <ArrowUpRight size={17}/></span></div></button>;
}
function ProjectDetails({project:p,onBack,onRate}:{project:Project;onBack:()=>void;onRate:()=>void}) {
  const [showQR,setShowQR]=useState(false);
  const publicUrl=new URL('https://rayssa-gm.github.io/webdev_11-11/');
  publicUrl.hash='/projetos/'+p.id;
  function downloadQR(){const svg=document.getElementById('project-qr');if(!svg)return;const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));const a=document.createElement('a');a.href=url;a.download=p.id+'-qr.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

  return <div className="details"><button className="back-link" onClick={onBack}><ArrowLeft size={17}/> Voltar ao catálogo</button><span className={p.modalidade==='Mostra Nacional'?'tag national':'tag extension'}>{p.modalidade}</span><span className="project-id">{p.id}</span><h2>{p.titulo}</h2><div className="detail-grid"><div><small>Área temática</small><b>{p.area_tematica}</b></div><div><small>Data e horário</small><b>{formatDate(p.data)} · {p.inicio}–{p.fim}</b></div><div><small>Local</small><b>{p.local}</b></div><div><small>Formato</small><b>{p.formato}</b></div></div><p className="note">A programação não disponibiliza resumo, autoria ou descrição individual deste trabalho.</p><button className="button primary" onClick={onRate}>Avaliar este projeto <ArrowUpRight size={17}/></button><button type="button" className="button secondary" aria-expanded={showQR} onClick={()=>setShowQR(v=>!v)}>{showQR?'Ocultar QR Code':'Compartilhar projeto por QR Code'}</button>{showQR&&<section aria-label="QR Code público do projeto"><h3>{p.id} · QR Code do projeto</h3><div style={{background:'#fff',padding:12,width:'fit-content',maxWidth:'100%'}}><QRCodeSVG id="project-qr" value={publicUrl.href} size={208} level="M" marginSize={4} title={'Acesso público ao projeto '+p.id}/></div><p>Escaneie para abrir os detalhes. A avaliação continua sujeita à jornada individual.</p><a href={publicUrl.href}>Abrir link público</a> <button type="button" className="button secondary" onClick={downloadQR}>Baixar QR Code (SVG)</button></section>}</div>;
}
export default App;
