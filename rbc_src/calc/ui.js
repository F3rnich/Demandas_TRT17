(function(){
'use strict';
const $ = id => document.getElementById(id);
const E = window.RBCEsperada, RR = window.RBCRelatorios;
const fmt = new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const f2 = v => (v===null||v===undefined||v==='') ? '' : fmt.format(v);
const rs = v => 'R$ '+f2(v);
const esc = s => String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const MESES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const mesTxt = k => MESES[+k.slice(5,7)-1]+'/'+k.slice(0,4);
const dataBr = d => d ? d.split('-').reverse().join('/') : '';
const ultimoDia = k => k+'-'+String(new Date(+k.slice(0,4),+k.slice(5,7),0).getDate()).padStart(2,'0');
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const TIPOS_REL = ['PROGRESSAO','FUNCOES','SUBSTITUICOES','VPNI','ATS','AQ','V1323'];   // AQ: sem relatório; com ficha, conferido por ela; sem ficha, informado aqui
const S = { devol:[], arquivos:[], recs:[], refs:{}, basePSO:{}, fichaInfo:{}, cats:{}, manual:[], res:null, etapa:1, abertos:{}, sel:null,
  rel:Object.fromEntries(TIPOS_REL.map(t=>[t,[]])), relArqs:[], esp:null, espBy:{}, cmp:null, ignorar:{}, ack:{}, anteriores:[], digitalizados:[] };
const CC = (typeof RBCCert!=='undefined') ? RBCCert : null;
const REGRA_IDS = ['vpniTabela','fcTabela','tabelaAte','divisor30Desde','fcAte','atsDesde','conferirDesde','ajuste1198Desde','ajuste1198Ate','gnDesde','gnSemVPIAte','divisorDiasDesde','gas','aqTrein','descontarFaltas','teto','tetoDesde','tetoAuto','semFichaTabela','gasAte','vpiTabela','gnFicha','passivoTabela','padraoDevido','aqPct','tabelaDias'];
const NOME = { SUBSIDIO:'Subsídio (magistrado)', FC_PREV:'Função com opção de contribuição', VB:'Vencimento', DIF2886:'Diferença Leis 8.622/8.627', GEXTRA:'Gratificação extraordinária', GAJ:'GAJ', APJ:'Adicional padrão judiciário', REDUTOR:'Redutor', ATS:'Adicional por tempo de serviço', VPI:'VPI', VPI_DED:'Dedução de VPI', VPNI:'VPNI (quintos/décimos)', VPNI_JUD:'VPNI judicial', VPNI_JUD_SEM_PSS:'VPNI judicial (sem contribuição)', FC:'Função comissionada', SUBST:'Substituição', V1323_VB:'13,23% s/ vencimento', V1323_GAJ:'13,23% s/ GAJ', V1323_ATS:'13,23% s/ ATS', V1323_VPNI:'13,23% s/ VPNI', V1323_FC:'13,23% s/ função', AQ:'Adicional de qualificação', AQ_TREIN:'AQ-Treinamento', GAE:'GAE', GAS:'GAS', FALTAS:'Faltas', V1198:'11,98%', PSS:'Contribuição previdenciária (PSS)', GN:'Gratificação natalina (13º)', PASSIVO:'Passivo / exercício anterior', IGNORAR:'Não entra na RBC', CLASSIFICAR:'Não reconhecida' };
const CURTO = { SUBSIDIO:'Subsídio', FC_PREV:'Função c/ PSS', VB:'Venc.', DIF2886:'Dif. 8622', GEXTRA:'Grat. extr.', GAJ:'GAJ', APJ:'APJ', REDUTOR:'Redutor', ATS:'ATS', VPI:'VPI', VPI_DED:'Ded. VPI', VPNI:'VPNI', VPNI_JUD:'VPNI jud.', FC:'Função', SUBST:'Subst.', V1323_VB:'13,23% VB', V1323_GAJ:'13,23% GAJ', V1323_ATS:'13,23% ATS', V1323_VPNI:'13,23% VPNI', V1323_FC:'13,23% FC', AQ:'AQ', AQ_TREIN:'AQ-Trein.', GAE:'GAE', GAS:'GAS', FALTAS:'Faltas', V1198:'11,98%' };
const nome = c => NOME[c] || RBC.CAT[c] || c;

// ------------------------------------------------------------ regras
function setRegras(r){ for (const k of REGRA_IDS){ const el=$('r_'+k); if(el.type==='checkbox') el.checked=!!r[k]; else if(k==='aqTrein') el.value = r[k]==='ficha'?'ficha':r[k]?'sim':'nao'; else el.value = r[k]==null?'':r[k]; } }
function getRegras(){
  const r={}; for (const k of REGRA_IDS){ const el=$('r_'+k); r[k] = el.type==='checkbox' ? el.checked : (el.value||''); }
  r.aqTrein = r.aqTrein==='sim' ? true : r.aqTrein==='nao' ? false : 'ficha';
  for (const k of ['ajuste1198Ate','gnDesde','gnSemVPIAte']) if(!r[k]) r[k]=null;
  if(!r.gasAte) r.gasAte='';
  if(!r.ajuste1198Desde) r.ajuste1198Desde=RBC.REGRAS_PADRAO.ajuste1198Desde;
  if(!r.divisorDiasDesde) r.divisorDiasDesde=RBC.REGRAS_PADRAO.divisorDiasDesde;
  if(!r.divisor30Desde) r.divisor30Desde=RBC.REGRAS_PADRAO.divisor30Desde;
  if(!r.tabelaAte) r.tabelaAte=null;
  r.tetoDesde = r.tetoDesde || (r.tetoAuto && S.tetoAuto && S.tetoAuto.desde ? S.tetoAuto.desde : '');
  return r;
}
// Sem ficha financeira a RBC sai inteira da tabela e a DIPROF faz o pro rata pelos dias do mês em qualquer competência
// (RRCs 2017–2021: ingresso em 13/12 = 19/31; progressão em 22/02 = 7/28). Com ficha, vale o divisor da folha (30 até 2017).
function regrasCalc(){ const r=getRegras(); if(!S.recs.length&&r.divisorDiasDesde===RBC.REGRAS_PADRAO.divisorDiasDesde) r.divisorDiasDesde=r.divisor30Desde||'1994-07';
  if(S.gaeAuto&&r.gaeDesde&&S.gaeAuto<r.gaeDesde) r.gaeDesde=S.gaeAuto; return r; }
// GAE antes de 12/2008 (anotação 8 da DIPROF): entra quando a contribuição descontada no ano mostra PSS sobre ela
// (ex.: oficial de justiça com PSS sobre a GAE desde 02/2008). Devolve o primeiro mês com GAE desse ano, ou ''.
function gaeIncidenciaFicha(){
  const R=S.res, ate=getRegras().gaeDesde||RBC.REGRAS_PADRAO.gaeDesde; if(!R) return '';
  const anos={};
  for(const l of R.linhas){ const g=l.bruto&&l.bruto.GAE; if(!l.fonte||!(g>0)||l.comp>=ate||l.pssFicha==null) continue;
    const a=anos[l.comp.slice(0,4)]=anos[l.comp.slice(0,4)]||{exc:0,dev:0,ini:l.comp};
    a.exc+=l.pssFicha-l.pssCalc; a.dev+=RBC.pssDevida(l.total+g,l.comp)-RBC.pssDevida(l.total,l.comp); }
  const ok=Object.keys(anos).sort().filter(y=>anos[y].dev>1&&anos[y].exc>=0.7*anos[y].dev);
  return ok.length?anos[ok[0]].ini:'';
}
function regrasAlteradas(){ const a=Object.assign(getRegras(),{tetoDesde:$('r_tetoDesde').value||''}), p=RBC.REGRAS_PADRAO; return REGRA_IDS.filter(k=>String(a[k]==null?'':a[k])!==String(p[k]==null?'':p[k])); }
setRegras(RBC.REGRAS_PADRAO);
$('r_reset').onclick=e=>{ e.preventDefault(); setRegras(RBC.REGRAS_PADRAO); calc(); };
for (const k of REGRA_IDS) $('r_'+k).addEventListener('change', calc);
// magistrado não tem gratificação de especialidade (GAE/GAS): o campo fica desativado
function ajustarCargo(){ const mg=$('cargo').value==='MAGISTRADO'; $('especialidade').disabled=mg; if(mg&&$('especialidade').value){ $('especialidade').value=''; $('espDesde').value=''; $('espDesde').disabled=true; } }
$('cargo').addEventListener('change', ajustarCargo);
for (const id of ['inicio','fim','cargo','espDesde']) $(id).addEventListener('change', calc);
$('especialidade').addEventListener('change',()=>{ calc(); });

// período efetivo: a RBC cobre todo o período de contribuição; desligamento em branco = último mês da ficha
function iniEf(){ let v=$('inicio').value; if(!v && S.recs.length) v=S.iniAuto||S.recs.map(r=>r.comp).sort()[0]+'-01'; return v; }
// Ingresso sem CTC/declaração: o dia sai do vencimento proporcional do primeiro mês da ficha (ex.: 13/30 do vencimento do mês
// seguinte = exercício desde o dia 18). Só quando a fração dá um número inteiro de dias (sem progressão ou reajuste no meio).
function deduzirIngresso(){
  if($('inicio').value||!S.res) return null;
  const L=S.res.linhas, a=L[0], b=L[1]; if(!a||!b||!a.fonte||!b.fonte||b.comp!==RBC.addM(a.comp,1)||a.comp<'1995-01') return null;   // antes de 1995 (URV, Real) a ficha tem meses parciais por outros motivos: no corpus, 1 erro em 1 caso
  const v0=a.bruto&&a.bruto.VB, v1=b.bruto&&b.bruto.VB; if(!(v0>0&&v1>0&&v0<v1-0.01)) return null;
  const dv=RBC.divisor(a.comp), n=v0/v1*dv, d=Math.round(n); if(Math.abs(n-d)>0.05||d<1||d>=dv) return null;
  const dia=dv-d+1; return {data:a.comp+'-'+String(dia).padStart(2,'0'), dias:d, dv, comp:a.comp};
}
// moeda de cada competência: a RBC usa a moeda da época, sem conversão; a média da aposentadoria só usa de 07/1994 em diante
// 03–06/1994: valores em URV, rotulados CR$ como no modelo da DIPROF (a moeda corrente era o cruzeiro real)
function moedaDe(k){ return k<'1986-03'?'Cr$':k<'1989-02'?'Cz$':k<'1990-04'?'NCz$':k<'1993-08'?'Cr$':k<'1994-07'?'CR$':'R$'; }
const naMedia = k => k>='1994-07';
// intervalos sem contribuição da CTC (dois períodos na certidão) que caem dentro do período em uso
function lacunasEf(){ const l=(S.ctc&&S.ctc.lacunas)||[], i=iniEf(), f=fimEf(); return l.filter(x=>i&&f&&x.ini>i&&x.fim<f); }
function fimEf(){ let v=$('fim').value; if(!v && S.recs.length){ const c=S.recs.map(r=>r.comp).sort(); v=ultimoDia(S.fimAuto||c[c.length-1]); } return v; }
// Meses do fim da ficha que só têm lançamento avulso (férias pagas adiantadas em dezembro com competência de janeiro, acertos):
// sem vencimento, subsídio nem contribuição, não são folha do mês. Devolve o último mês com folha e os avulsos depois dele.
function mesesAvulsos(){
  const todos=[...new Set(S.recs.map(r=>r.comp))].sort(), folha=new Set();
  for(const r of S.recs){ if(r.folha==='G') continue; const c=S.cats[r.cod+'|'+r.desc]||RBC.classify(r.cod,r.desc);
    if(((c==='VB'||c==='SUBSIDIO')&&r.v>0.005)||(c==='PSS'&&r.v<-0.005)) folha.add(r.comp); }
  const ult=[...folha].sort().pop(); if(!ult) return {ult:'',avulsos:[]};
  return {ult, avulsos:todos.filter(k=>k>ult)};
}

// ------------------------------------------------------------ PDFs
async function pdfDoc(buf){
  const doc=await pdfjsLib.getDocument({data:new Uint8Array(buf)}).promise; const pages=[];
  for(let n=1;n<=doc.numPages;n++){
    const p=await doc.getPage(n); const vp=p.getViewport({scale:1}); const tc=await p.getTextContent();
    pages.push({items:tc.items.map(it=>{const t=pdfjsLib.Util.transform(vp.transform,it.transform);return {str:it.str,x:t[4],y:t[5],w:it.width};})});
  }
  RR.decodificarFonte(pages);   // CTCs do SEI/SGP com fonte sem tabela de caracteres
  return {doc,pages};
}
function ligarDrop(dropId,fileId,fn){
  const d=$(dropId), f=$(fileId);
  d.onclick=()=>f.click();
  d.onkeydown=e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); f.click(); } };
  d.ondragover=e=>{e.preventDefault();d.classList.add('over');};
  d.ondragleave=()=>d.classList.remove('over');
  d.ondrop=e=>{e.preventDefault();d.classList.remove('over');fn(e.dataTransfer.files);};
  f.onchange=e=>{ fn(e.target.files); e.target.value=''; };
}
ligarDrop('drop','file',lerArquivos);
ligarDrop('dropRel','fileRel',lerRelatorios);

// ------------------------------------------------------------ etapa 1: relatórios do RH
const OPC = {
  tipoVPNI:[['DECIMOS','Décimos'],['QUINTOS','Quintos']],
  natureza:[['ADMINISTRATIVA','Administrativa'],['JUDICIAL','Judicial']],
  tipoAQ:[['ESPECIALIZACAO','Especialização'],['MESTRADO','Mestrado'],['DOUTORADO','Doutorado'],['TREINAMENTO','Treinamento (120 h)'],['GRADUACAO_TECNICO','Graduação (técnico)']]
};
const cIni=['ini','date','Início'], cFim=['fim','date','Fim'], cCod=['cod','text','Código'];
const REL = {
  PROGRESSAO:{titulo:'Progressão e enquadramento', cols:[cIni,cFim,['classe','text','Classe'],['padrao','text','Padrão'],['revogada','chk','Revogada']], novo:{origem:'manual'},
    dica:'Cada linha é um período em uma classe e padrão. Linhas revogadas não entram no cálculo.'},
  FUNCOES:{titulo:'Funções comissionadas', cols:[cIni,cFim,['cod','text','Código (ex.: FC-03)'],['nome','text','Função']]},
  SUBSTITUICOES:{titulo:'Substituições', cols:[cIni,cFim,['cod','text','Função substituída (ex.: FC-05)']]},
  VPNI:{titulo:'VPNI (quintos e décimos)', cols:[cIni,cFim,cCod,['tipo','sel','Tipo',OPC.tipoVPNI],['natureza','sel','Natureza',OPC.natureza]], novo:{tipo:'DECIMOS',natureza:'ADMINISTRATIVA'},
    dica:'Uma linha por parcela incorporada, a partir da data em que passou a ser paga.'},
  ATS:{titulo:'Adicional por tempo de serviço', cols:[['ini','date','A partir de'],['pct','num','Percentual acumulado (%)']]},
  AQ:{titulo:'Adicional de qualificação', cols:[cIni,cFim,['tipo','sel','Título',OPC.tipoAQ],['pct','num','% (se diferente da lei)']], novo:{tipo:'ESPECIALIZACAO'},
    dica:'Opcional. Sem relatório, vale a ficha: se houve AQ pago no mês, o direito é presumido e o valor devido é calculado pela tabela (até 2025, % do vencimento da Lei 11.416; desde 2026, valores de referência). O nível é deduzido do valor pago. Linhas preenchidas aqui têm prioridade sobre a ficha.'},
  V1323:{titulo:'13,23% (decisão judicial)', cols:[cIni,cFim], dica:'Períodos em que o 13,23% foi devido. Não vem de relatório: informe se houver.'}
};
const ORIGEM = { ficha:['ok','confere com o vencimento pago'], relatorio:['ok','do relatório'], relatorioOk:['ok','do relatório; confere com o vencimento pago'], corrigido:['att','ajustado pelo vencimento pago — confira'], relatorioDif:['att','da CTC; a ficha pagou outro padrão — confira'], leitura:['info','lido da imagem — confira'], incerta:['att','incerto — confira'], anterior:['ok','confere com a planilha da DIPROF (RBC anterior)'], presumida:['att','presumida: A1 no exercício, +1 padrão por ano — confira'], manual:['info','informado por você'] };
function tagOrigem(r){ const o=ORIGEM[r.origem]; return o?`<span class="tag ${o[0]}"${r.dica?` title="Texto lido: ${esc(r.dica)}"`:''}>${o[1]}${r.origem==='corrigido'&&r.relOrig?' (relatório: '+esc(r.relOrig)+')':r.origem==='relatorioDif'&&r.refFicha?' (ficha: '+esc(r.refFicha)+')':''}</span>`:''; }

function celula(t,i,c,r){
  const [k,tp,lab,opc]=c, v=r[k], a=`data-t="${t}" data-i="${i}" data-c="${k}" aria-label="${esc(lab)}, linha ${i+1}"`;
  if(tp==='date') return `<input type="date" ${a} value="${esc(v||'')}">`;
  if(tp==='num') return `<input type="number" step="0.01" ${a} value="${v==null?'':esc(v)}">`;
  if(tp==='chk') return `<input type="checkbox" ${a}${v?' checked':''}>`;
  if(tp==='sel') return `<select ${a}>${opc.map(([x,l])=>`<option value="${x}"${x===v?' selected':''}>${esc(l)}</option>`).join('')}</select>`;
  return `<input type="text" ${a} value="${esc(v||'')}" autocomplete="off">`;
}
function renderRelTabelas(){
  const el=$('relTabelas'); const foco=document.activeElement&&el.contains(document.activeElement)?document.activeElement.dataset:null;
  el.innerHTML=TIPOS_REL.map(t=>{
    const R=REL[t], rows=S.rel[t], arq=S.relArqs.find(a=>a.tipo===t&&!a.erro);
    const nInc=t==='PROGRESSAO'?rows.filter(r=>r.origem==='incerta'&&!r.revogada).length:0;
    const aberto = rows.length && (t==='PROGRESSAO' || S.abertos['rel'+t]);
    return `<details class="relbox" data-rel="${t}"${aberto||S.abertos['rel'+t]?' open':''}><summary>${esc(R.titulo)} <span class="muted small" style="font-weight:400">${rows.length?rows.length+' linha(s)':'vazio'}${arq?' · '+esc(arq.nome):''}</span>${nInc?` <span class="tag att">${nInc} a conferir</span>`:''}</summary>
      ${R.dica?`<p class="muted small" style="margin:6px 0 8px">${esc(R.dica)}</p>`:''}
      ${t==='PROGRESSAO'&&rows.some(r=>r.ocr)&&!S.res?'<div class="aviso info" style="margin:0 0 10px"><span class="ic">i</span><div>A progressão veio como imagem. A classe e o padrão serão conferidos com o vencimento pago assim que a ficha for enviada.</div></div>':''}
      ${rows.length?`<div class="tw" style="max-height:none"><table class="ed"><thead><tr>${R.cols.map(c=>`<th class="l">${esc(c[2])}</th>`).join('')}${t==='PROGRESSAO'?'<th class="l">Conferência</th>':''}<th></th></tr></thead><tbody>${rows.map((r,i)=>`<tr>${R.cols.map(c=>`<td>${celula(t,i,c,r)}</td>`).join('')}${t==='PROGRESSAO'?`<td data-tag="${i}">${tagOrigem(r)}</td>`:''}<td><button class="btn link" data-rm-rel="${t}|${i}" aria-label="Remover linha ${i+1}">Remover</button></td></tr>`).join('')}</tbody></table></div>`:''}
      <button class="btn sec peq" data-add-rel="${t}" style="margin-top:10px">Adicionar linha</button>
    </details>`; }).join('');
  if(foco&&foco.t){ const x=el.querySelector(`[data-t="${foco.t}"][data-i="${foco.i}"][data-c="${foco.c}"]`); if(x) x.focus(); }
}
$('relTabelas').addEventListener('toggle',e=>{ const d=e.target; if(d.dataset&&d.dataset.rel) S.abertos['rel'+d.dataset.rel]=d.open; },true);
$('relTabelas').addEventListener('change',e=>{
  const x=e.target, d=x.dataset; if(!d.t) return;
  const r=S.rel[d.t][+d.i]; if(!r) return;
  let v = x.type==='checkbox'?x.checked : x.type==='number'?(x.value===''?null:parseFloat(x.value.replace(',','.'))) : x.value;
  if(x.type==='text' && d.c!=='nome') v=v.trim().toUpperCase();
  r[d.c]=v;
  if(d.t==='PROGRESSAO' && (d.c==='classe'||d.c==='padrao')){ r.origem='manual'; const td=document.querySelector(`[data-tag="${d.i}"]`); if(td) td.innerHTML=tagOrigem(r); }
  calc();
});
$('relTabelas').addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return;
  if(b.dataset.addRel){ const t=b.dataset.addRel; S.rel[t].push(Object.assign({ini:'',fim:''},REL[t].novo||{})); S.abertos['rel'+t]=true; renderRelTabelas(); const l=document.querySelectorAll(`[data-t="${t}"][data-c="ini"]`); if(l.length) l[l.length-1].focus(); calc(); }
  if(b.dataset.rmRel){ const [t,i]=b.dataset.rmRel.split('|'); S.rel[t].splice(+i,1); renderRelTabelas(); calc(); }
});
function renderArqRel(){
  const TIT={PROGRESSAO:'progressão',FUNCOES:'funções',SUBSTITUICOES:'substituições',VPNI:'VPNI',ATS:'ATS',AQ:'adicional de qualificação'};
  $('filesRel').innerHTML=S.relArqs.map(a=>`<li><span class="sit ${a.erro?'att':a.st==='ok'?'ok':'none'}">${esc(a.nome)}</span><span class="q">${a.erro?esc(a.erro):a.st!=='ok'?esc(a.msg||'Lendo…'):`${TIT[a.tipo]||a.tipo}: ${a.n} linha(s)${a.ocr?' (lida da imagem)':''}${a.msgFim?' — '+esc(a.msgFim):''}`}</span></li>`).join('');
}
const TESS='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/';
function carregarScript(src){ return new Promise((ok,err)=>{ const s=document.createElement('script'); s.src=src; s.onload=ok; s.onerror=()=>err(new Error('não foi possível carregar o leitor de imagem; verifique a conexão')); document.head.appendChild(s); }); }
async function ocrProgressao(doc,msg){
  if(!window.Tesseract){ msg('Carregando o leitor de imagem…'); await carregarScript(TESS+'tesseract.min.js'); }
  msg('Preparando o leitor de imagem…');
  msg('Baixando o leitor de imagem (cerca de 15 MB na primeira vez)…');
  const w=await Promise.race([Tesseract.createWorker('por',1,{workerPath:TESS+'worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int'}),
    new Promise((_,rej)=>setTimeout(()=>rej(new Error('o leitor de imagem não carregou em 3 minutos (rede bloqueando cdn.jsdelivr.net?)')),180000))]);
  const listas=[];
  try{
    for(let n=1;n<=doc.numPages;n++){
      const pg=await doc.getPage(n);
      // duas resoluções: cada leitura pode perder uma linha que a outra pega
      for(const [j,dpi] of [[1,300],[2,200]]){
        if(j===2&&ocrProgressao.soUma) continue;
        msg(`Lendo a imagem (página ${n} de ${doc.numPages}${ocrProgressao.soUma?'':', leitura '+j+' de 2'})…`);
        // limita o tamanho: digitalização com página "gigante" (escaneada a 72 dpi) geraria imagem enorme e lenta
        const v1=pg.getViewport({scale:1}), larg=Math.max(v1.width,v1.height);
        const vp=pg.getViewport({scale:Math.min(dpi/72,(j===1?3500:2400)/larg)}); const cv=document.createElement('canvas'); cv.width=Math.ceil(vp.width); cv.height=Math.ceil(vp.height);
        const ctx=cv.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,cv.width,cv.height);
        await pg.render({canvasContext:ctx,viewport:vp}).promise;
        const {data}=await w.recognize(cv); listas.push(RR.parseProgressaoTexto(data.text)); if(j===1) (ocrProgressao.textos=ocrProgressao.textos||[]).push(data.text);
        // CTC: uma leitura basta (a dupla leitura é para as tabelas de progressão)
        if(n===1&&j===1&&/TEMPO\s+DE\s+(CONTRIBUI|SERVI)/i.test(data.text)) ocrProgressao.soUma=true;
      }
    }
  } finally { await w.terminate(); }
  return RR.juntarProgressoes(listas);
}
// CTC / declaração de tempo de contribuição: preenche os dados do servidor e as tabelas (progressão, funções, anuênios,
// quintos) que ainda não vieram de relatório do RH. Relatório do RH, quando enviado, prevalece.
// duas CTCs na pasta (original e retificada): vale a mais recente — "retificada" no nome, data de emissão ou número maior
function ctcMaisNova(m,nome,ant){
  if(!ant) return true;
  if(/RETIFIC/i.test(nome)&&!/RETIFIC/i.test(ant.arquivo||'')) return true;
  if(/RETIFIC/i.test(ant.arquivo||'')&&!/RETIFIC/i.test(nome)) return false;
  const iso=d=>d&&/^\d{2}\/\d{2}\/\d{4}$/.test(d)?d.split('/').reverse().join('-'):'';
  if(iso(m.ctcData)&&iso(ant.ctcData)&&iso(m.ctcData)!==iso(ant.ctcData)) return iso(m.ctcData)>iso(ant.ctcData);
  const num=x=>{ const k=/(\d+)\/(\d{4})/.exec(x||''); return k?+k[2]*10000+ +k[1]:0; };
  return num(m.ctcNumero)>=num(ant.ctcNumero);
}
function aplicarCTC(r,info,ocr){
  const m=r.meta||{}, pre=[];
  m.arquivo=info.nome;
  if(S.ctc&&!ctcMaisNova(m,info.nome,S.ctc)){ info.tipo='CTC'; info.n=0; info.msgFim=`não usada: vale a CTC mais recente (${esc(S.ctc.ctcNumero||S.ctc.arquivo||'')})`; info.st='ok'; renderArqRel(); return; }
  // substitui o que a CTC anterior tinha preenchido (o que o usuário digitou fica)
  if(S.ctc){ const a=S.ctc; if(a.inicio&&$('inicio').value===a.inicio) $('inicio').value=''; if(a.fim&&$('fim').value===a.fim) $('fim').value='';
    for(const t of ['PROGRESSAO','FUNCOES','SUBSTITUICOES','ATS','VPNI']) if((S.rel[t]||[]).every(x=>x.fonte==='CTC')) S.rel[t]=[];
    const ia=S.relArqs.find(x=>x!==info&&x.tipo==='CTC'&&x.n); if(ia){ ia.msgFim=`substituída pela CTC mais recente (${esc(m.ctcNumero||info.nome)})`; ia.n=0; } }
  if(m.cargo&&!$('cargo').value){ $('cargo').value=m.cargo==='JUIZ'?'MAGISTRADO':m.cargo; pre.push('cargo'); S.cargoAuto='CTC'; }
  if(m.especialidade&&!$('especialidade').value){ $('especialidade').value=m.especialidade; $('espDesde').disabled=false; pre.push('especialidade'); }
  if(m.inicio&&!$('inicio').value){ $('inicio').value=m.inicio; pre.push('início do período'); }
  if(m.fim&&!$('fim').value){ $('fim').value=m.fim; pre.push('fim do período'); }
  S.ctc=m;
  const usados=[];
  const por={PROGRESSAO:r.PROGRESSAO, FUNCOES:r.FUNCOES, SUBSTITUICOES:(r.SUBSTITUICOES||[]).map(o=>({cod:o.cod,ini:o.ini,fim:o.fim})), ATS:r.ATS, VPNI:[].concat(...(r.VPNI||[]).map(v=>Array.from({length:v.parcelas||1},()=>({cod:v.cod,tipo:v.tipo,natureza:v.natureza,ini:v.ini,fim:v.fim||''}))))};
  for(const [t,rows] of Object.entries(por)){
    if(!rows||!rows.length) continue;
    const doRH=S.relArqs.some(a=>a.tipo===t&&a!==info);
    if(doRH) continue;
    S.rel[t]=rows.map(o=>Object.assign({},o,{fim:o.fim||'',fonte:'CTC'},t==='PROGRESSAO'?{origem:ocr?'incerta':'relatorio'}:{})); usados.push(t);
  }
  info.tipo='CTC'; info.n=usados.reduce((a,t)=>a+S.rel[t].length,0);
  const nomes={PROGRESSAO:'progressão',FUNCOES:'funções',SUBSTITUICOES:'substituições',ATS:'anuênios',VPNI:'quintos/décimos'};
  const tt=m.teto==='sim'?'contribuição limitada ao teto do RGPS':m.teto==='migrou'?'migrou para a previdência complementar'+(m.tetoDesde?' em '+m.tetoDesde.split('-').reverse().join('/'):''):m.teto==='nao'?'sem limitação ao teto':'';
  info.msgFim=[usados.length?'tabelas: '+usados.map(t=>nomes[t]).join(', '):'nenhuma tabela legível', pre.length?'preenchido: '+pre.join(', '):'', tt, ocr?'lida por imagem — confira':''].filter(Boolean).join(' · ');
  if(r.frequencia&&r.frequencia.some(f=>f.faltas>0)) info.msgFim+=' · faltas na CTC: '+r.frequencia.filter(f=>f.faltas>0).map(f=>f.ano+' ('+f.faltas+')').join(', ');
  info.st='ok'; renderArqRel();
}
// PDF digitalizado pelo SEI traz só o carimbo de rodapé como texto ("<título> SEI 0000000-00.0000.0.00.0000 / pg. N"):
// página com o carimbo e quase nada além dele conta como imagem; o título do carimbo diz o tipo do documento
const CARIMBO_SEI=/SEI\s*\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\s*\/\s*pg\.\s*\d+/;
function charsTexto(pages){ return pages.reduce((s,p)=>{ const t=p.items.map(i=>i.str).join('').replace(/\s/g,''); return s+(CARIMBO_SEI.test(p.items.map(i=>i.str).join(' '))&&t.length<250?0:t.length); },0); }
function pareceCTCImg(pages,nome){ const t=pages.map(p=>p.items.map(i=>i.str).join('')).join(' ');
  return /TEMPO\s*(DE\s*)?CONTRIBUI|CERTID[ÃA]O\s*DE\s*TEMPO/i.test(t)||/(^|[^A-Z])(CTC|DTC)([^A-Z]|$)|tempo.{0,4}(de.{0,4})?contribui/i.test(nome||''); }
async function lerRelatorios(list){
  const fila=[...list]; if(!fila.length) return;
  for(const f of fila){
    const info={nome:f.name,tipo:null,n:0,erro:'',st:'lendo',msg:'Lendo…'}; S.relArqs.push(info); renderArqRel();
    try{
      let tipo, rows;
      if(/\.(csv|txt|xlsx?|xlt[xm]?|xlsm|ods)$/i.test(f.name)){
        // planilha ou CSV exportado do sistema de RH: colunas reconhecidas pelo cabeçalho
        const buf=await f.arrayBuffer(); let m2;
        if(/\.(csv|txt)$/i.test(f.name)){ let t=new TextDecoder('utf-8').decode(buf); if(t.includes('\uFFFD')) t=new TextDecoder('windows-1252').decode(buf); m2=RR.lerCSV(t); }
        else { const wb=XLSX.read(buf,{type:'array',cellDates:false}); m2=[]; for(const n of wb.SheetNames){ m2=m2.concat(XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,dateNF:'dd/mm/yyyy',defval:''})); } }
        const r=RR.tabelaRelatorio(m2,f.name); tipo=r.tipo;
        if(!tipo) throw new Error('Planilha não reconhecida: confira se a primeira linha tem os nomes das colunas (ex.: Dt. Mudança, Data Fim, Classe, Padrão).');
        rows=r.rows.map(o=>Object.assign({},o,{fim:o.fim||''},tipo==='PROGRESSAO'?{origem:'relatorio'}:{}));
      } else {
      if(!/\.pdf$/i.test(f.name)) throw new Error('Formato não aceito. Envie PDF, CSV, XLS ou XLSX.');
      const {doc,pages}=await pdfDoc(await f.arrayBuffer());
      const chars=charsTexto(pages);
      if(chars<30){
        tipo='PROGRESSAO'; info.ocr=true; ocrProgressao.textos=[]; ocrProgressao.soUma=false;
        rows=(await ocrProgressao(doc,m=>{info.msg=m;renderArqRel(); if(S.lendoImg) $('tudoSt').textContent=`Lendo por imagem ${f.name}: ${m} Pode levar alguns minutos.`;})).map(r=>({ini:r.ini,fim:r.fim||'',classe:'',padrao:'',revogada:r.revogada,dica:r.dica,origem:'incerta',ocr:true}));
        const txt=(ocrProgressao.textos||[]).join('\n');
        // CTC digitalizada: lida pelo mesmo reconhecimento de texto; o que vier é conferido pela ficha e pelo usuário
        if(/TEMPO\s+DE\s+(CONTRIBUI|SERVI)/i.test(txt) && !/RELA..O\s+DAS\s+BASES/i.test(txt)){ aplicarCTC(RR.parseCTC(txt),info,true); continue; }
        // relatório de substituições digitalizado: não é progressão
        if(/SUBSTITUI/i.test(txt) && !/PADR[ÃA]O/i.test(txt)){ tipo='SUBSTITUICOES';
          rows=RR.parseSubstituicoes((ocrProgressao.textos||[]).slice(0,1).map(t=>({items:t.split('\n').map((str,i)=>({str,x:0,y:i*12,w:str.length*5}))}))); }
      } else {
        tipo=RR.tipoRelatorio(pages);
        if(tipo==='CTC'){ aplicarCTC(RR.parseCTC(pages),info,false); continue; }
        if(!tipo) throw new Error('Documento não reconhecido. Os aceitos são: CTC ou declaração de tempo de contribuição, progressão, funções, substituições, VPNI e ATS.');
        if(tipo==='AQ') throw new Error('Não há relatório de AQ: o AQ e o AQ-Treinamento são conferidos pela ficha.');
        if(tipo==='PROGRESSAO'){ // preenche os dados do servidor que estiverem em branco
          const d=RR.dadosServidor(pages), pre=[];
          if(d.nome&&!$('nome').value){ $('nome').value=d.nome; pre.push('nome'); }
          if(d.cargo&&!$('cargo').value){ $('cargo').value=d.cargo; pre.push('cargo'); }
          if(d.especialidade!==undefined&&!$('especialidade').value&&d.especialidade){ $('especialidade').value=d.especialidade; pre.push('especialidade'); }
          if(d.exercicio&&!$('inicio').value){ $('inicio').value=d.exercicio; pre.push('ingresso (data de exercício)'); }
          if(pre.length) info.msgFim='preenchido a partir do relatório: '+pre.join(', ')+' — confira';
        }
        const fn={FUNCOES:RR.parseFuncoes,SUBSTITUICOES:RR.parseSubstituicoes,VPNI:RR.parseVPNI,ATS:RR.parseATS,PROGRESSAO:RR.parseProgressao}[tipo];
        rows=fn(pages).map(r=>{ const o=Object.assign({},r); delete o.perda; delete o.concedido; if(!o.fim) o.fim=''; if(tipo==='PROGRESSAO') o.origem='relatorio'; if(tipo==='SUBSTITUICOES') delete o.nome; return o; });
      }
      }
      if(tipo==='SUBSTITUICOES'){
        // o RH costuma emitir um relatório por período: os arquivos se somam (o mesmo arquivo reenviado troca as próprias linhas)
        S.relArqs=S.relArqs.filter(a=>a===info||a.tipo!==tipo||a.nome!==info.nome);
        info.semCod=rows.filter(r=>!r.cod).length; info.umaData=rows.filter(r=>r.umaData).length;
        rows=rows.map(r=>({ini:r.ini,fim:r.fim||'',cod:r.cod||'',arq:f.name}));
        const outras=S.rel[tipo].filter(r=>r.fonte!=='CTC'&&r.arq!==f.name), ch=r=>r.ini+'|'+r.fim+'|'+r.cod, ja=new Set(outras.map(ch));
        const novas=rows.filter(r=>!ja.has(ch(r))&&ja.add(ch(r)));
        info.tipo=tipo; info.n=rows.length; S.rel[tipo]=rows.length?outras.concat(novas).sort((a,b)=>a.ini<b.ini?-1:a.ini>b.ini?1:0):S.rel[tipo];
        if(info.semCod||!rows.length) S.abertos['relSUBSTITUICOES']=true;
      } else {
      S.relArqs=S.relArqs.filter(a=>a===info||a.tipo!==tipo);
      info.tipo=tipo; info.n=rows.length; S.rel[tipo]=rows; }
      if(!rows.length) info.erro='Nenhuma linha encontrada. Preencha a tabela abaixo ou envie o mesmo relatório em CSV/XLSX.';
      if(tipo==='SUBSTITUICOES') info.msgFim=(info.semCod?`${info.semCod} sem o código da função: preencha na tabela abaixo; `:'')+(info.umaData?`${info.umaData} com uma data só (contada como um dia); `:'')+'confira as linhas';
    }catch(e){ console.error(e); info.erro=e.message||String(e); }
    info.st='ok'; renderArqRel();
  }
  renderRelTabelas(); calc();
}
// classe/padrão lidos da imagem: confirmados pelo vencimento pago na ficha
function vbFichaPara(ini,fim){
  if(!S.res) return null;
  const k=ini.slice(8,10)==='01'?ini.slice(0,7):RBC.addM(ini.slice(0,7),1);
  const kf=fim?(fim===ultimoDia(fim.slice(0,7))?fim.slice(0,7):RBC.addM(fim.slice(0,7),-1)):'9999-12';
  // prefere um mês já em real (fichas antigas podem trazer valores anteriores a 07/1994 convertidos)
  const ok=S.res.linhas.filter(l=>l.comp>=k&&l.comp<=kf&&l.fonte&&l.bruto&&l.bruto.VB>0);
  const l=ok.find(x=>x.comp>='1994-07'&&x.comp<=RBC.addM(k>'1994-07'?k:'1994-07',3))||ok.find(x=>x.comp<=RBC.addM(k,3));
  return l?{k:l.comp,vb:l.bruto.VB}:null;
}
// Linha de progressão confirmada pela planilha de trabalho da DIPROF (coluna CLASSE/PADRÃO): os meses inteiros do período
// trazem só essa referência; o mês da mudança ("A-1 até 01/A-2") precisa citá-la. Sem mês inteiro, basta o mês de início.
function confAnterior(r){
  const nrm=x=>String(x||'').toUpperCase().replace(/\s|-/g,''), npd=x=>{ x=String(x||'').trim(); return /^\d+$/.test(x)?String(+x):x; };
  const eq=x=>nrm(x.classe)===nrm(r.classe)&&npd(x.padrao)===npd(r.padrao);
  for(const a of S.anteriores){ const refs=a.r&&a.r.refs; if(!refs||!Object.keys(refs).length) continue;
    const k0=r.ini.slice(0,7), kf=r.fim?r.fim.slice(0,7):'9999-12'; let inteiros=0, bate=true;
    for(const [k,rs] of Object.entries(refs)){ if(k<=k0||k>=kf) continue; inteiros++; if(!(rs.length===1&&eq(rs[0]))){ bate=false; break; } }
    if(inteiros&&bate) return true;
    if(!inteiros&&refs[k0]&&refs[k0].some(eq)) return true; }
  return false;
}
function aplicarSugestoes(){
  const cargo=$('cargo').value; if(!cargo) return false; let mud=false;
  const nrm=x=>String(x||'').toUpperCase().replace(/\s|-/g,'').replace(/^N[ISA](?=[A-D])/,'');
  const npd=x=>{ x=String(x||'').trim().toUpperCase(); return /^\d+$/.test(x)?String(+x):x; };
  for(const r of S.rel.PROGRESSAO){
    // linha de relatório em texto: confere com o vencimento pago; se a ficha indicar outra referência, ajusta e avisa
    // CTC lida por imagem com classe/padrão: mesma conferência; sem mês de ficha para conferir, continua incerta
    const ctcImg=r.fonte==='CTC'&&(r.origem==='incerta'||r.origem==='anterior')&&r.classe&&r.padrao;
    if(!r.ocr&&(r.origem==='relatorio'||r.origem==='relatorioOk'||r.origem==='relatorioDif'||r.origem==='corrigido'||ctcImg)&&r.ini&&!r.revogada){
      const ref=vbFichaPara(r.ini,r.fim);
      if(!ref){   // sem ficha: a coluna CLASSE/PADRÃO da planilha da DIPROF (RBC anterior) é a outra fonte
        if(ctcImg||r.origem==='anterior'){ const ok=confAnterior(r); const o=ok?'anterior':'incerta'; if(r.origem!==o){ r.origem=o; mud=true; } }
        continue; }
      const d=ref.k+'-01'>r.ini?ref.k+'-01':r.ini;
      const sg=E.sugerirRef(BASE,r.cargo||cargo,d,'',ref.vb);   // dois vínculos: a linha traz o cargo do período
      const orig=r.relOrig?r.relOrig.split(' '):[r.classe,r.padrao];
      if(!sg||sg.origem!=='ficha') continue;
      let igual=nrm(sg.classe)===nrm(orig[0])&&npd(sg.padrao)===npd(orig[1]);
      // reajuste pago com atraso (ex.: Lei 12.774 em 2013): o vencimento pago é o da referência do relatório na tabela anterior
      if(!igual) for(let m=1;m<=18&&!igual;m++){ const v=E.vbTabela(BASE,r.cargo||cargo,orig[0],orig[1],RBC.addM(d.slice(0,7),-m)+'-15'); if(v!=null&&Math.abs(v-ref.vb)<0.02) igual=true; }
      // progressão paga com atraso: algum mês do período pagou o vencimento da referência do relatório
      if(!igual){ const k0=r.ini.slice(0,7), kf=r.fim?r.fim.slice(0,7):'9999-12';
        igual=S.res.linhas.some(l=>l.comp>k0&&l.comp<=kf&&l.fonte&&l.bruto&&l.bruto.VB>0&&Math.abs((E.vbTabela(BASE,r.cargo||cargo,orig[0],orig[1],l.comp+'-15')??-1)-l.bruto.VB)<0.02); }
      // CTC em texto com padrão diferente do pago: a DIPROF certifica o padrão da CTC (4 RBCs do corpus); a página avisa
      const dif=!igual&&!ctcImg&&r.fonte==='CTC'&&E.vbTabela(BASE,r.cargo||cargo,orig[0],orig[1],d)!=null; r.refFicha=dif?sg.classe+' '+sg.padrao:undefined;
      const n=igual||dif?{classe:orig[0],padrao:orig[1],origem:dif?'relatorioDif':'relatorioOk',relOrig:undefined}:{classe:sg.classe,padrao:sg.padrao,origem:'corrigido',relOrig:orig.join(' ')};
      if(n.classe!==r.classe||n.padrao!==r.padrao||n.origem!==r.origem){ Object.assign(r,n); if(!n.relOrig) delete r.relOrig; mud=true; }
      continue;
    }
    if(!r.ocr||r.origem==='manual'||!r.ini) continue;
    const ref=vbFichaPara(r.ini,r.fim);
    const d=ref?(ref.k+'-01'>r.ini?ref.k+'-01':r.ini):r.ini;
    const s=E.sugerirRef(BASE,cargo,d,r.dica,ref&&ref.vb);
    const n=s?{classe:s.classe,padrao:s.padrao,origem:s.origem}:{classe:'',padrao:'',origem:'incerta'};
    if(n.classe!==r.classe||n.padrao!==r.padrao||n.origem!==r.origem){ Object.assign(r,n); mud=true; }
  }
  return mud;
}
function dadosServidor(){
  const cargo=$('cargo').value, ini=iniEf(), fim=fimEf();
  if(!cargo||!ini||!fim||ini>fim) return null;
  const ord=l=>l.slice().sort((a,b)=>a.ini<b.ini?-1:a.ini>b.ini?1:0);
  let prog=ord(S.rel.PROGRESSAO.filter(p=>p.ini&&p.classe&&p.padrao&&!(p.origem==='presumida'&&S.recs.length)));   // com ficha, a presunção cede ao vencimento pago
  // sem relatório de progressão (caso comum: a DIPROF trabalha com a ficha e a CTC), a classe/padrão vem do vencimento pago
  if(!prog.length) prog=progDaFicha(cargo,ini,fim);
  else if(prog[0].ini>ini){
    // relatório/CTC começa depois do ingresso (ex.: CTC sem as referências anteriores a 1992): o início vem da ficha
    const p0=prog[0].ini, vesp=new Date(Date.UTC(+p0.slice(0,4),+p0.slice(5,7)-1,+p0.slice(8,10)-1)).toISOString().slice(0,10);
    const antes=progDaFicha(cargo,ini,fim).filter(p=>p.ini<p0).map(p=>Object.assign({},p,{fim:(!p.fim||p.fim>=p0)?vesp:p.fim}));
    prog=antes.concat(prog);
  }
  // progressões retificadas com prescrição (CTC: efeito financeiro só a partir de uma data): antes dela vale o que foi pago
  if(prog.length&&S.ctc&&S.ctc.efeitoProgDesde&&S.recs.length&&S.ctc.efeitoProgDesde>ini){
    const ef=S.ctc.efeitoProgDesde, vesp=new Date(Date.UTC(+ef.slice(0,4),+ef.slice(5,7)-1,+ef.slice(8,10)-1)).toISOString().slice(0,10);
    const antes=progDaFicha(cargo,ini,fim).filter(p=>p.ini<ef).map(p=>Object.assign({},p,{fim:(!p.fim||p.fim>=ef)?vesp:p.fim}));
    if(antes.length){ const cobre=prog.find(p=>p.ini<ef&&(!p.fim||p.fim>=ef));
      prog=antes.concat(cobre?[Object.assign({},cobre,{ini:ef})]:[]).concat(prog.filter(p=>p.ini>=ef)); } }
  if(!prog.length) return null;
  const per=l=>ord(l.filter(r=>r.ini)).map(r=>Object.assign({},r,{fim:r.fim||null}));
  const atsRel=per(S.rel.ATS).filter(r=>r.pct!=null);
  return { cargo, especialidade:$('especialidade').value, espDesde:$('especialidade').value&&$('espDesde').value||null, inicio:ini, fim, lacunas:lacunasEf(),
    progressoes:prog.map(p=>({ini:p.ini,fim:p.fim||null,classe:p.classe,padrao:p.padrao,revogada:!!p.revogada,cargo:p.cargo&&p.cargo!==cargo?p.cargo:undefined})),
    funcoes:per(S.rel.FUNCOES).map(r=>Object.assign(r,{cod:RR.codFuncao(r.cod)||r.cod})).filter(r=>r.cod), substituicoes:per(S.rel.SUBSTITUICOES).map(r=>Object.assign(r,{cod:RR.codFuncao(r.cod)||r.cod})).filter(r=>r.cod),
    vpni:per(S.rel.VPNI).filter(r=>r.cod), funcoesFicha:S.rel.FUNCOES.length?[]:funcoesDaFicha(), ats:atsRel.length?atsRel:atsDaFicha(), aq:per(S.rel.AQ).filter(r=>r.tipo), v1323:per(S.rel.V1323), aqFicha:aqDaFicha(), vpiSem1323:!S.recs.length };
}
// Progressão inferida da ficha: classe/padrão de cada mês pelo vencimento pago (mês cheio, folha normal). Meses sem ficha:
// carreira da Lei 11.416/2006 (A1–A5, B6–B10, C11–C13) avança um padrão a cada 12 meses a partir da última mudança vista
// e recua da mesma forma antes da primeira; nas demais tabelas mantém a referência mais próxima. Tudo marcado "inferido".
const SEQ11416=['A-1','A-2','A-3','A-4','A-5','B-6','B-7','B-8','B-9','B-10','C-11','C-12','C-13'];
function progDaFicha(cargo,ini,fim){
  if(!S.res) return [];
  const pts=[];
  for(const l of S.res.linhas){
    if(!l.fonte||!l.bruto||!(l.bruto.VB>0)||l.comp===ini.slice(0,7)||l.comp===fim.slice(0,7)) continue;
    // o vencimento pode ser de outro cargo (servidor com dois vínculos, ex.: técnico e depois analista)
    let sg=E.sugerirRef(BASE,cargo,l.comp+'-15','',l.bruto.VB), cg=cargo;
    if((!sg||sg.origem!=='ficha')&&cargo!=='MAGISTRADO') for(const c of CARGOS){ if(c===cargo) continue; const s2=E.sugerirRef(BASE,c,l.comp+'-15','',l.bruto.VB); if(s2&&s2.origem==='ficha'){ sg=s2; cg=c; break; } }
    if(!sg||sg.origem!=='ficha') continue;
    pts.push({k:l.comp,classe:sg.classe,padrao:String(sg.padrao),cargo:cg,vb:l.bruto.VB});
  }
  if(!pts.length) return [];
  // reajuste pago com atraso (ex.: Lei 12.774 em 2013): o vencimento não mudou e, na tabela nova, o mesmo valor é de um padrão
  // mais baixo. Ninguém regride: vale o padrão do mês anterior, e o vencimento devido é o da tabela nova (S.reajAtraso)
  S.reajAtraso=new Set();
  for(let i=1;i<pts.length;i++){ const a=pts[i-1], b=pts[i], nx=p=>SEQ11416.indexOf(p.classe+'-'+(/^\d+$/.test(p.padrao)?+p.padrao:p.padrao)), ia=nx(a), ib=nx(b);
    if(b.k<'2006-06'||a.cargo!==b.cargo||ia<0||ib<0||ib>=ia) continue;
    // o padrão que tinha esse vencimento na tabela anterior, igual ou acima do que o servidor já tinha
    let r=null; for(let m=1;m<=18&&!r;m++){ const x=E.sugerirRef(BASE,b.cargo,RBC.addM(b.k,-m)+'-15','',b.vb); if(x&&x.origem==='ficha'&&nx({classe:x.classe,padrao:String(x.padrao)})>=ia) r=x; }
    if(!r) continue; let [cl,pd]=[r.classe,String(r.padrao)], ir=nx({classe:cl,padrao:pd});
    // progressão anual: 12 meses no mesmo padrão, avança um
    let j=i-1; while(j>0&&pts[j-1].cargo===a.cargo&&pts[j-1].classe===a.classe&&pts[j-1].padrao===a.padrao) j--;
    const meses=(+b.k.slice(0,4)-+pts[j].k.slice(0,4))*12+(+b.k.slice(5,7)-+pts[j].k.slice(5,7));
    if(meses>=12&&ir===ia&&ir<SEQ11416.length-1) [cl,pd]=SEQ11416[ir+1].split('-');
    const dv=E.vbTabela(BASE,b.cargo,cl,pd,b.k+'-15'); if(!(dv>b.vb+0.02)) continue;
    b.classe=cl; b.padrao=pd; S.reajAtraso.add(b.k); }
  // outro cargo só vale como vínculo próprio se aparecer em pelo menos 6 meses seguidos (evita acerto casual de valor)
  for(let i=0;i<pts.length;){ let j=i; while(j<pts.length&&pts[j].cargo===pts[i].cargo) j++; if(pts[i].cargo!==cargo&&j-i<6) pts.splice(i,j-i); else i=j; }
  if(!pts.length) return [];
  const ref=p=>p.cargo+'|'+p.classe+'-'+(/^\d+$/.test(p.padrao)?+p.padrao:p.padrao);
  const out=[]; let cur=null;
  for(const p of pts){ if(cur&&ref(cur)===ref(p)){ cur.ult=p.k; continue; } cur={ini:p.k+'-01',ult:p.k,classe:p.classe,padrao:p.padrao,cargo:p.cargo,origem:'ficha'}; out.push(cur); }
  const refCP=p=>p.classe+'-'+(/^\d+$/.test(p.padrao)?+p.padrao:p.padrao);
  const passo=(r,n)=>{ const i=SEQ11416.indexOf(refCP(r)); if(i<0) return null; const j=Math.min(SEQ11416.length-1,Math.max(0,i+n)); const [c,pd]=SEQ11416[j].split('-'); return {classe:c,padrao:pd}; };
  const res=[];
  // antes da primeira referência vista
  const f0=out[0]; if(ini.slice(0,7)<f0.ini.slice(0,7)){
    let k=f0.ini.slice(0,7), n=0; const ant=[];
    while(k>ini.slice(0,7)){ const k2=RBC.addM(k,-12); n--; const st=k>='2007-01'?passo(f0,n):null; const iniP=k2<ini.slice(0,7)?ini:k2+'-01';
      ant.unshift(Object.assign({ini:iniP,fim:ultimoDia(RBC.addM(k,-1)),origem:'inferida',cargo:f0.cargo},st||{classe:f0.classe,padrao:f0.padrao})); k=k2; }
    res.push(...ant);
  }
  out.forEach((o,i)=>{ const nx=out[i+1]; res.push({ini:o.ini,fim:nx?ultimoDia(RBC.addM(nx.ini.slice(0,7),-1)):null,classe:o.classe,padrao:o.padrao,cargo:o.cargo,origem:'ficha'}); });
  // depois da última referência vista: progressão anual presumida (só na carreira da Lei 11.416)
  const ul=out[out.length-1], last=res[res.length-1];
  if(ul.ult<fim.slice(0,7)&&SEQ11416.includes(refCP(ul))){
    last.fim=ultimoDia(ul.ult); let k=RBC.addM(ul.ult,1), base=ul.ini.slice(0,7), n=0;
    while(k<=fim.slice(0,7)){ let prox=RBC.addM(base,12*(n+1)); while(prox<=ul.ult){ n++; prox=RBC.addM(base,12*(n+1)); }
      const st=passo(ul,n); const ate=prox>fim.slice(0,7)?null:ultimoDia(RBC.addM(prox,-1));
      res.push(Object.assign({ini:k+'-01',fim:ate,origem:'inferida',cargo:ul.cargo},st)); if(!ate) break; k=prox; n++; }
  }
  return res;
}
// Sem ficha e sem progressão (CTC só com a referência atual): carreira da Lei 11.416 — A1 no exercício e um padrão a cada
// 12 meses (art. 9º). É presunção: marcada para conferência e substituída por qualquer progressão informada.
function presumirProgressao(){
  if(S.recs.length||S.rel.PROGRESSAO.length) return '';
  const cg=$('cargo').value, ini=(S.ctc&&S.ctc.exercicio)||iniEf(), fim=fimEf();
  if(!/ANALISTA|T[ÉE]CNICO|AUXILIAR/.test(cg)||!ini||!fim||ini<'2006-12-15'||ini>fim) return '';
  const dt=s=>new Date(Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))), iso=d=>d.toISOString().slice(0,10);
  const rows=[]; let d=ini;
  for(let n=0;d<=fim&&n<SEQ11416.length;n++){
    const nx=dt(d); nx.setUTCFullYear(nx.getUTCFullYear()+1); const prox=iso(nx), vesp=new Date(nx.getTime()-864e5);
    const [classe,padrao]=SEQ11416[n].split('-');
    rows.push({ini:d,fim:prox>fim||n===SEQ11416.length-1?'':iso(vesp),classe,padrao,origem:'presumida'}); d=prox;
  }
  S.rel.PROGRESSAO=rows; renderRelTabelas();
  return ` Sem ficha financeira nem progressão: classe e padrão <b>presumidos</b> (A1 em ${brData(ini)} e um padrão a cada 12 meses) — confira na etapa 1.`;
}
// Função sem relatório: o código sai do valor pago no mês (com ou sem opção de contribuição), comparado com a tabela de FC.
// Mês de entrada/saída (valor parcial) entra no período com o dia estimado pelo valor. Só alimenta a esperada (conferência).
let FC_CODS=null;
function funcoesDaFicha(){
  if(!S.res) return [];
  const ix=BASE.__ix||(BASE.__ix=E.indexar(BASE)); FC_CODS=FC_CODS||[...new Set((BASE.fc||[]).map(r=>r[2]))];
  const val=(cod,k)=>E.valorFuncao(ix,cod,k+'-15');
  const ms=[];
  for(const l of S.res.linhas){ if(!l.fonte||!l.bruto) continue; const p=(l.bruto.FC_PREV||0)+(l.bruto.FC||0); if(p<1) continue;
    const cod=FC_CODS.find(c=>{ const v=val(c,l.comp); return v!=null&&Math.abs(v-p)<=0.5; });
    ms.push({k:l.comp,p,cod}); }
  const out=[]; let cur=null;
  for(let i=0;i<ms.length;i++){ const m=ms[i];
    if(m.cod){ if(cur&&cur.cod===m.cod&&RBC.addM(cur.ult,1)===m.k){ cur.ult=m.k; continue; } cur={cod:m.cod,ini:m.k+'-01',ult:m.k}; out.push(cur); continue; }
    // valor parcial: começo do próximo período ou fim do anterior
    const nx=ms[i+1], dv=RBC.divisor(m.k);
    if(nx&&nx.cod&&RBC.addM(m.k,1)===nx.k){ const v=val(nx.cod,m.k); if(v&&m.p<v){ const dias=Math.round(m.p/v*dv); cur={cod:nx.cod,ini:m.k+'-'+String(Math.max(1,dv-dias+1)).padStart(2,'0'),ult:m.k}; out.push(cur); continue; } }
    if(cur&&RBC.addM(cur.ult,1)===m.k){ const v=val(cur.cod,m.k); if(v&&m.p<v){ cur.fimDia=Math.max(1,Math.round(m.p/v*dv)); cur.ult=m.k; cur.fechado=true; } }
  }
  return out.map((o,i)=>({cod:o.cod,ini:o.ini,fim:o.fechado?o.ult+'-'+String(o.fimDia).padStart(2,'0'):ultimoDia(o.ult),origem:'ficha'}));
}
// ATS sem relatório: percentual pago na ficha (ATS ÷ vencimento), por período
function atsDaFicha(){
  if(!S.res) return []; const out=[]; let cur=null;
  for(const l of S.res.linhas){ if(!l.fonte||!l.bruto||!(l.bruto.VB>0)) continue; const p=l.bruto.ATS?Math.round(l.bruto.ATS/l.bruto.VB*100):0;
    if(cur&&cur.pct===p){ cur.fim=ultimoDia(l.comp); continue; } cur={ini:l.comp+'-01',fim:ultimoDia(l.comp),pct:p}; out.push(cur); }
  if(out.length) out[out.length-1].fim=null;
  return out.filter(o=>o.pct>0);
}
// AQ e AQ-Treinamento: havendo pagamento no mês, presume-se o direito; o valor devido é calculado pela tabela da carreira
function aqDaFicha(){
  if(!S.res) return null; const o={};
  for(const l of S.res.linhas){ const b=l.bruto||{}; if(b.AQ>0.005||b.AQ_TREIN>0.005) o[l.comp]={VB:b.VB||0,AQ:b.AQ||0,AQ_TREIN:b.AQ_TREIN||0}; }
  return o;
}

// dados do cabeçalho da ficha do FolhaWeb (cargo, data de exercício): só preenchem campos vazios
function infoFicha(inf){
  if(!inf) return; Object.assign(S.fichaInfo, inf);
  const c=String(inf.cargo||'').toUpperCase();
  const cg=/ANALISTA/.test(c)?'ANALISTA JUDICIÁRIO':/T[ÉE]CNICO/.test(c)?'TÉCNICO JUDICIÁRIO':/AUXILIAR/.test(c)?'AUXILIAR JUDICIÁRIO':'';
  if(cg&&!$('cargo').value){ $('cargo').value=cg; S.cargoAuto='ficha'; }
  const m=String(inf.exercicio||'').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if(m&&!$('inicio').value){ $('inicio').value=m[3]+'-'+m[2]+'-'+m[1]; }
}
// cargo pelo vencimento pago: cada mês com ficha vota no cargo cuja tabela tem aquele vencimento na data
const CARGOS=['AUXILIAR JUDICIÁRIO','TÉCNICO JUDICIÁRIO','ANALISTA JUDICIÁRIO'];
function cargoPelaFicha(){
  // usa todas as fichas, não só o período informado (a CTC pode cobrir só um dos vínculos)
  if(!S.recs.length) return null; const vb={}, sb={};
  for(const r of S.recs){ if(r.folha!=='N') continue; const c=S.cats[r.cod+'|'+r.desc]||RBC.classify(r.cod,r.desc);
    if(c==='VB') vb[r.comp]=(vb[r.comp]||0)+r.v; else if(c==='SUBSIDIO') sb[r.comp]=(sb[r.comp]||0)+r.v; }
  const v={}; let n=0; const sub=Object.values(sb).filter(x=>x>0).length;
  for(const [k,x] of Object.entries(vb)){ if(!(x>0)) continue; n++;
    // mesmos fatores da sugestão de referência: 11,98% e conversões de moeda nas fichas antigas
    const fs=k<'1994-07'?[1,1.1198,1000,2750,2750000]:[1,1.1198];
    for(const cg of CARGOS){ const cs=E.candidatos(BASE,cg,k+'-15'); if(fs.some(f=>cs.some(c=>Math.abs(c.vb-x*f)<=Math.max(0.05,c.vb*0.0002,f*0.006)))) v[cg]=(v[cg]||0)+1; } }
  if(sub>=3&&sub>=(n+sub)*0.5) return {cargo:'MAGISTRADO',votos:sub,n:n+sub};
  const o=Object.entries(v).sort((a,b)=>b[1]-a[1]); if(!o.length) return null;
  const [cg,q]=o[0], seg=o[1]?o[1][1]:0;
  return q>=3&&q>=seg*2?{cargo:cg,votos:q,n,outros:o.slice(1)}:null;
}
// especialidade pelo que a ficha pagou: GAE → oficial de justiça; GAS → segurança. "Desde" só quando a ficha
// mostra meses anteriores sem a gratificação (do contrário vale a posse)
function espPelaFicha(){
  if(!S.res) return null; const L=S.res.linhas.filter(l=>l.fonte&&l.bruto&&l.bruto.VB>0);
  for(const [cat,esp] of [['GAE','OFICIAL'],['GAS','SEGURANCA']]){
    const com=L.filter(l=>l.bruto[cat]>0); if(com.length<2) continue;
    const p=com[0].comp, antes=L.filter(l=>l.comp<p).length;
    return {esp, desde:antes>=2?p+'-01':'', meses:com.length};
  }
  return null;
}
// ------------------------------------------------------------ ficha financeira
async function lerArquivos(list){
  // planilhas antes dos PDFs (trazem a folha de cada lançamento); cópias de trabalho por último
  const fila=[...list].sort((a,b)=>(/\.pdf$/i.test(a.name)?1:0)-(/\.pdf$/i.test(b.name)?1:0)||(COPIA.test(a.name)?1:0)-(COPIA.test(b.name)?1:0)); if(!fila.length) return;
  $('barraSt').textContent='Lendo '+fila.length+' arquivo(s)…';
  for (const f of fila){
    const info={nome:f.name, anos:'', erro:'', dup:0};
    try{
      const buf=await f.arrayBuffer(); let recs=[], refs={};
      if (/\.pdf$/i.test(f.name)){ const pg=(await pdfDoc(buf)).pages; const r=RBC.isFichaSGRH(pg)?RBC.parseFichaSGRH(pg):RBC.isFichaAntigaPDF(pg)?RBC.parseFichaAntigaPDF(pg):RBC.isFolhaWebPorFolha(pg)?RBC.parseFolhaWebPorFolha(pg):RBC.parseFolhaWebPages(pg); recs=r.recs; refs=(RBC.isFichaSGRH(pg)||RBC.isFichaAntigaPDF(pg))?{}:(r.refs||{}); if(r.info) infoFicha(r.info); }
      else if (/\.(xlsx?|xlt[xm]?|xlsm)$/i.test(f.name)){ const wb=XLSX.read(buf,{type:'array'});
        // sistema antigo (planilha longa) ou FolhaWeb exportado em planilha (Big Grid). Usa a primeira aba reconhecida: as
        // seguintes costumam ser cópias de trabalho (conferências, ajustes) e duplicariam lançamentos
        for(const n of wb.SheetNames){ const rows=XLSX.utils.sheet_to_json(wb.Sheets[n]); let r=null;
          if(RBC.isBigGrid(rows)){ const b=RBC.parseBigGrid(rows); r=b.recs; if(r.length){ Object.assign(S.basePSO,b.basePSO); infoFicha(b.info); } }
          else if(RBC.isRelRemuneracao(rows)){ const b=RBC.parseRelRemuneracao(rows); r=b.recs; if(r.length) infoFicha(b.info); }
          else if(rows.length&&(('Código Rubrica' in rows[0])||RBC.isLongDB(rows))) r=RBC.parseLongRows(rows,typeof RUBCOD!=='undefined'?RUBCOD:null);
          if(r&&r.length){ recs=r; break; } } }
      else info.erro='Formato não aceito. Envie .xls, .xlsx ou .pdf.';
      if(!info.erro && !recs.length) info.erro='Nenhum lançamento encontrado. Confira se é a ficha financeira exportada do sistema.';
      // mês já lido de outro arquivo (cópia, outro formato da mesma ficha): fica o primeiro
      const ja=new Set(S.recs.map(r=>r.comp));
      const novos=recs.filter(r=>!ja.has(r.comp));
      info.dup=recs.length-novos.length;
      const anos=[...new Set(novos.map(r=>r.ano))].sort(); info.anos=anos.length?(anos.length>1?anos[0]+' a '+anos[anos.length-1]:String(anos[0])):'';
      S.recs=S.recs.concat(novos); Object.assign(S.refs,refs);
      for(const p of devolDaFicha(novos)) if(!S.devol.some(q=>q.obs===p.obs)) S.devol.push(p);
    }catch(e){ info.erro='Não foi possível ler o arquivo ('+(e.message||e)+').'; }
    S.arquivos.push(info);
  }
  calc();
  if(S.relArqs.length||S.rel.PROGRESSAO.length) renderRelTabelas();
}

// ------------------------------------------------------------ cálculo
function ignMap(){ const o={}; for(const k in S.ignorar) o[k]=true; return o; }
// Função e substituição só integram a base do PSS até fcAte (nov/1998, anotação 1 da DIPROF). Depois disso, pago ≠ esperado nelas
// não é diferença da RBC: vai para "fora" (só informação). Com opção pela contribuição (FC_PREV), a função continua na base.
function separarForaBase(m){
  const ate=S.res.regras.fcAte; if(m.comp<=ate) return Object.assign(m,{fora:[]});
  const l=S.res.linhas.find(x=>x.comp===m.comp), opc=!!(l&&l.bruto&&Math.abs(l.bruto.FC_PREV||0)>0.005);
  const f=i=>i.sit!=='sem ficha'&&(i.cat==='SUBST'||(i.cat==='FC'&&!opc));
  return Object.assign(m,{fora:m.itens.filter(f),itens:m.itens.filter(i=>!f(i))});
}
// Desligamento no meio do mês: os dias trabalhados podem vir na folha do mês seguinte (rescisão). Se o mês do desligamento não
// tem vencimento e o do mês seguinte é o do mês anterior pelos dias de exercício (±1%), essa folha é a do mês do desligamento
function recsCalc(){
  S.rescisao=''; const fim=$('fim').value; if(!fim||fim===ultimoDia(fim.slice(0,7))) return S.recs;
  const k=fim.slice(0,7), dep=RBC.addM(k,1), ant=RBC.addM(k,-1);
  const vb=c=>S.recs.reduce((a,r)=>a+(r.comp===c&&r.folha!=='G'&&!r.seq&&(S.cats[r.cod+'|'+r.desc]||RBC.classify(r.cod,r.desc))==='VB'?r.v:0),0);
  if(S.recs.some(r=>r.comp===k)) return S.recs;
  const a=vb(ant), d=vb(dep), dias=+fim.slice(8), dv=RBC.divisor(k);
  if(!(a>0&&d>0)||Math.abs(d-a*dias/dv)>a*0.01) return S.recs;
  S.rescisao=dep; const [ano,mes]=k.split('-').map(Number);
  return S.recs.map(r=>r.comp===dep?Object.assign({},r,{comp:k,ano,mes}):r);
}
function calc(){ ajustarCargo();
  { const m=mesesAvulsos(); S.avulsos=m.avulsos; S.fimAuto=m.avulsos.length?m.ult:''; }
  S.iniAuto=''; let ini=iniEf(); const fim=fimEf();
  S.res=null; const recs=recsCalc();
  S.tetoAuto=RBC.detectarTeto(S.recs, ini);
  if(S.ctc&&S.ctc.teto==='sim') S.tetoAuto={desde:(S.ctc.inicio||ini||'').slice(0,7), motivo:'CTC: contribuição limitada ao teto do RGPS'};
  else if(S.ctc&&S.ctc.teto==='migrou'&&S.ctc.tetoDesde) S.tetoAuto={desde:S.ctc.tetoDesde.slice(0,7), motivo:'CTC: migração para a previdência complementar'};
  else if(S.ctc&&S.ctc.teto==='nao') S.tetoAuto=S.tetoAuto&&S.tetoAuto.desde?Object.assign({},S.tetoAuto,{motivo:S.tetoAuto.motivo+' — atenção: a CTC diz que não houve adesão'}):{desde:'',motivo:'CTC: sem limitação ao teto do RGPS'};
  { const t=S.tetoAuto, el=$('tetoDica'); if(el) el.textContent = t&&t.desde ? `Detectado: desde ${t.desde.slice(5,7)}/${t.desde.slice(0,4)} (${t.motivo})` : t ? t.motivo : 'Sem contribuição ao Funpresp na ficha'; }
  // sem ficha, mas com progressão (CTC ou relatório): a RBC sai inteira da tabela (meses marcados "sem ficha")
  if((S.recs.length || S.rel.PROGRESSAO.length) && ini && fim && ini<=fim){
    try{ S.gaeAuto=''; const rg=regrasCalc(); if($('cargo').value==='MAGISTRADO'||S.recs.some(r=>r.fonte==='relSGRH')) rg.gnFicha=true;   // relatório do SGRH traz a linha do 13º
      S.res = RBC.calcular(recs,{inicio:ini, fim, lacunas:lacunasEf(), cats:S.cats, refs:S.refs, tabela:TABELA, regras:rg, manual:S.manual, ignorarAloc:ignMap()});
      if(S.recs.length){ const di=deduzirIngresso(); S.iniInfo=di; if(di){ S.iniAuto=di.data; ini=di.data; S.res = RBC.calcular(recs,{inicio:ini, fim, lacunas:lacunasEf(), cats:S.cats, refs:S.refs, tabela:TABELA, regras:rg, manual:S.manual, ignorarAloc:ignMap()}); } }
      if(S.recs.length){ const g=gaeIncidenciaFicha(); if(g){ S.gaeAuto=g; rg.gaeDesde=g; S.res = RBC.calcular(recs,{inicio:ini, fim, lacunas:lacunasEf(), cats:S.cats, refs:S.refs, tabela:TABELA, regras:rg, manual:S.manual, ignorarAloc:ignMap()}); } } }
    catch(e){ console.error(e); S.res=null; }
  }
  // desligamento informado que alcança mês só com lançamento avulso: o mês fica na RBC pela tabela, mas não há folha a conferir
  if(S.res) for(const l of S.res.linhas) if(S.avulsos.includes(l.comp)){ l.conferir=false; l.avulso=true; }
  if(aplicarSugestoes()) renderRelTabelas();
  S.esp=null; S.cmp=null; S.espBy={};
  const d=dadosServidor();
  if(d){ try{ S.esp=E.calcularEsperada(BASE,d,Object.assign(regrasCalc(),{aqTreinAnos:S.res?S.res.aqTreinAnos:{},
    // ficha com competência própria (Big Grid: "Ano/Mês" × "Ano/Mês Folha"): a substituição já está no mês do exercício
    substMesSeguinte:!S.recs.some(r=>/SUBSTITU/i.test(r.desc||'')&&r.pago&&r.pago!==r.comp)})); for(const l of S.esp.linhas) S.espBy[l.comp]=l; if(S.res&&S.recs.length) S.cmp=E.comparar(S.esp,S.res).filter(m=>!S.avulsos.includes(m.comp)).map(separarForaBase); /* sem ficha não há pago para comparar */ }catch(e){ console.error(e); S.esp=null; } }
  limitarRetroativos();
  aplicarTabelaAntiga();
  aplicarSemFicha();
  aplicarTeto();
  totaisConferencia();
  // 13º anterior a gnDesde: fora da RBC; vai para a certidão complementar de gratificação natalina
  if(S.res){ S.gnCert=S.res.gns.filter(g=>g.fora); S.res.gns=S.res.gns.filter(g=>!g.fora); } else S.gnCert=[];
  renderTudo();
}
// Antes de 07/1994 (regra tabelaAte), a RBC usa a remuneração da tabela (prática da DIPROF): com os reajustes mensais e os
// atrasados da época, a ficha não espelha o mês de competência. Parcelas sem tabela (função, substituição, lançamentos manuais) vêm da ficha.
function padraoDevidoAplica(k,vbPago){
  if(S.ctc&&S.ctc.efeitoProgDesde&&k<S.ctc.efeitoProgDesde.slice(0,7)) return false;   // retificação com prescrição: antes do efeito financeiro vale o que foi pago
  const d=k+'-15', pr=S.rel.PROGRESSAO.filter(r=>!r.revogada&&r.ini&&r.ini<=ultimoDia(k)&&(!r.fim||r.fim>=k+'-01'));
  if(!pr.length||!pr.every(r=>/^relatorio/.test(r.origem||''))) return false;
  const cg=pr[pr.length-1].cargo||$('cargo').value; if(!cg) return false;
  for(let m=0;m<=18;m++){ const s=E.sugerirRef(BASE,cg,RBC.addM(k,-m)+'-15','',vbPago); if(s&&s.origem==='ficha') return true; }
  return false;
}
// retroativo distribuído além do valor de tabela devido no mês (ex.: GAJ de 07/2004 paga em 10/2004 por 12 meses): a parte
// que passa da tabela sai da RBC (a DIPROF põe o aumento só a partir da vigência). Só quando o vencimento do mês confere com
// a tabela (padrão confirmado), e só para parcelas de tabela do cargo efetivo
function limitarRetroativos(){
  if(!S.res||!S.esp) return;
  const TAB=['VB','GAJ','APJ','DIF2886','GEXTRA','ATS'];
  const porMes={};   // retroativo distribuído em cada mês, por parcela
  for(const lg of S.res.log||[]){ if(lg.tipo!=='retroativo'||!TAB.includes(lg.cat)) continue;
    for(const a of lg.aloc||[]){ const m=porMes[a.comp]=porMes[a.comp]||{cats:{},pagoEm:new Set()}; m.cats[lg.cat]=(m.cats[lg.cat]||0)+a.valor; m.pagoEm.add(lg.pagoEm); if(a.fonteNivel) m.nivel=true; } }
  for(const [k,m] of Object.entries(porMes)){
    const l=S.res.linhas.find(x=>x.comp===k), e=S.espBy[k]; if(!l||!e||!l.fonte||!(e.inc.VB>0)) continue;
    // padrão confirmado: o vencimento da ficha antes do retroativo, ou o vencimento final, é o da tabela devida
    const rg0=getRegras(), f1198=k>='1996-01'&&rg0.ajuste1198Desde&&k>=rg0.ajuste1198Desde&&k<=(rg0.ajuste1198Ate||'')?1.1198:1;   // no log o atrasado está sem os 11,98%
    const vbOrig=RBC.r2((l.v.VB||0)-(m.cats.VB||0)*f1198);
    const lei96=k<'1997-01'&&[...m.pagoEm].every(x=>x>='1997-01');   // atrasado da Lei 9.421/96 (efeitos a partir de 01/1997)
    if(!(Math.abs(vbOrig-e.inc.VB)<(lei96?0.06:0.02)||Math.abs((l.v.VB||0)-e.inc.VB)<0.02)) continue;
    // o motor distribuiu o retroativo como diferença de nível (progressão paga com atraso, "fonteNivel"): a progressão deduzida
    // da ficha começa no mês do pagamento, então a tabela do mês ainda tem o padrão anterior — o retroativo vale
    if(m.nivel&&!lei96&&(l.v.VB||0)>e.inc.VB+0.02) continue;   // (se o vencimento final já é o da tabela, o excesso está nas outras parcelas: limita)   // (se o vencimento final já é o da tabela, o excesso está nas outras parcelas: limita)
    const soma=o=>TAB.reduce((a,c)=>a+(o[c]||0),0);
    if(soma(l.v)<=soma(e.inc)+0.05) continue;
    if(!l.vFicha) l.vFicha=l.v; l.v=Object.assign({},l.v);
    for(const c of TAB){ if(e.inc[c]!=null) l.v[c]=e.inc[c]; else delete l.v[c]; }
    l.total=RBC.r2(Object.values(l.v).reduce((x,y)=>x+y,0)); (l.ajustes=l.ajustes||[]).push(`retroativo de ${[...m.pagoEm].map(mesTxt).join(', ')} limitado ao valor de tabela do mês`);
    l.pssCalc=RBC.pssDevida(l.total,l.comp,getRegras().teto); l.dif=RBC.r2(l.pssFicha-l.pssCalc);
  }
}
function vpniPagaDepois(k){ return S.recs.some(r=>r.comp>k&&r.v>0&&/(EX(ERC[IÍ]CIOS?)?\.?\s*ANT|D\.?E\.?A\b)/i.test(r.desc||'')&&/D[EÉ]CIMOS|QUINTOS|VPNI/i.test(r.desc||'')); }
// mês em que o período começa ou termina
function bordaMes(k){ return k===(iniEf()||'').slice(0,7)||k===(fimEf()||'').slice(0,7); }
// percentual do AQ por mês, quando o que a folha pagou (todas as linhas do mês) é exatamente um percentual legal do vencimento pago
function pctAQ(){
  const m={}; for(const r of S.recs){ if(r.folha!=='N') continue; const c=RBC.classify(r.cod,r.desc); if(c!=='VB'&&c!=='AQ') continue; const o=m[r.comp]=m[r.comp]||{VB:0,AQ:0,n0:0}; if(c==='VB'){ if(!r.seq) o.VB+=r.v; } else { o.AQ+=r.v; if(!r.seq) o.n0+=r.v; } }
  const out={}; for(const k in m){ const o=m[k]; if(!(o.VB>0)||!(o.AQ>0)) continue; for(const a of [o.n0,o.AQ]){ const p=Math.round(a/o.VB*200)/2; if(a>0&&p>=5&&p<=15&&Math.abs(RBC.r2(o.VB*p/100)-a)<=0.02){ out[k]=p; break; } } }
  return out;
}
// AQ devido no mês = percentual × vencimento devido. A folha às vezes lança no mesmo valor o AQ do mês e um acerto, e o motor
// não acha o mês do pagamento: o percentual vem dos meses em que o valor pago é exato
function aplicarAQ(){
  S.aqPct=null; if(getRegras().aqPct===false) return;
  const pct=pctAQ(), ks=Object.keys(pct).sort(); if(!ks.length) return;
  S.aqPct=new Set(S.res.linhas.filter(l=>pct[l.comp]).map(l=>l.comp));
  { // atrasado do AQ anterior ao primeiro mês pago inteiro: vai aos meses imediatamente anteriores, pelo percentual do mês
    const k0=ks[0], p=pct[k0], ant=S.res.linhas.filter(l=>l.comp<k0&&l.comp>='2006-06'&&(l.fonte||(l.bruto&&l.bruto.VB>0))&&l.v.VB>0);
    let pool=S.res.linhas.reduce((a,l)=>a+(l.comp<k0?(l.v.AQ||0):0),0)+(S.res.pend||[]).filter(x=>x.cat==='AQ'&&x.comp<k0).reduce((a,x)=>a+x.valor,0);
    if(pool>0.02){ for(const l of S.res.linhas) if(l.comp<k0&&l.v.AQ){ l.v=Object.assign({},l.v); delete l.v.AQ; l.__aq=1; }
      for(let i=ant.length-1;i>=0&&pool>0.02;i--){ const l=ant[i], pg=RBC.r2((l.bruto&&l.bruto.VB>0?l.bruto.VB:l.v.VB)*p/100), f=pool>=pg*0.98?1:pool/pg; l.v=Object.assign({},l.v,{AQ:RBC.r2(l.v.VB*p/100*f)}); l.__aq=1; pool-=pg; }
      for(const l of S.res.linhas) if(l.__aq){ delete l.__aq; const t=RBC.r2(Object.values(l.v).reduce((x,y)=>x+y,0)); if(Math.abs(t-l.total)<0.005) continue; l.total=t; (l.ajustes=l.ajustes||[]).push(`AQ de ${String(p).replace('.',',')}% pago com atraso`); l.pssCalc=RBC.pssDevida(l.total,l.comp,getRegras().teto); l.dif=RBC.r2(l.pssFicha-l.pssCalc); } } }
  for(const l of S.res.linhas){
    if(!l.fonte||l.daTabela||!(l.v.VB>0)) continue; let p=pct[l.comp];
    if(p==null){ let a=null,d=null; for(const k of ks){ if(k<l.comp) a=k; else { d=k; break; } } if(!a||!d||pct[a]!==pct[d]) continue; p=pct[a]; S.aqPct.add(l.comp); }
    const dev=RBC.r2(l.v.VB*p/100); if(Math.abs(dev-(l.v.AQ||0))<=0.03) continue;
    if(!l.vFicha) l.vFicha=l.v; l.v=Object.assign({},l.v,{AQ:dev}); l.total=RBC.r2(Object.values(l.v).reduce((x,y)=>x+y,0));
    (l.ajustes=l.ajustes||[]).push(`AQ de ${String(p).replace('.',',')}% sobre o vencimento do mês`);
    l.pssCalc=RBC.pssDevida(l.total,l.comp,getRegras().teto); l.dif=RBC.r2(l.pssFicha-l.pssCalc);
  }
}
function aplicarTabelaAntiga(){
  const ate=getRegras().tabelaAte; if(!ate||!S.esp||!S.res) return;
  for(const l of S.res.linhas){
    if(l.comp>ate) continue; const e=S.espBy[l.comp]; if(!e) continue;
    // parcelas que a tabela define (cargo efetivo, função, substituição, VPNI) vêm só dela; da ficha fica o resto (AQ, GAS…)
    // função e VPNI só saem da ficha quando há de onde a tabela tirá-las (CTC/relatório com funções ou VPNI); sem isso, ficam as da ficha
    // (por mês: a ficha só perde a função/VPNI quando a CTC/relatório registra função/VPNI naquele mês e a tabela tem o valor)
    const cobre=(lst,k)=>(lst||[]).some(r=>r.ini&&r.ini.slice(0,7)<=k&&(!r.fim||r.fim.slice(0,7)>=k));
    const temFC=(cobre(S.rel.FUNCOES,l.comp)||cobre(S.rel.SUBSTITUICOES,l.comp))&&(e.v.FC!=null||e.v.SUBST!=null), temVPNI=cobre(S.rel.VPNI,l.comp)&&(e.v.VPNI!=null||e.v.VPNI_JUD!=null);
    const DA_TABELA=['VB','GAJ','APJ','DIF2886','GEXTRA',...(temFC?['REDUTOR','FC','SUBST']:[]),...(temVPNI?['VPNI','VPNI_JUD']:[])];
    const v=Object.assign({},e.inc); for(const c in l.v) if(!(c in e.v)&&!DA_TABELA.includes(c)) v[c]=l.v[c];
    l.vFicha=l.v; l.v=v; l.total=RBC.r2(Object.values(v).reduce((a,b)=>a+b,0)); l.daTabela=true;
    l.pssCalc=RBC.pssDevida(l.total,l.comp); if(l.fonte) l.dif=RBC.r2(l.pssFicha-l.pssCalc);
  }
  // Modelo da DIPROF (RBCs conferidas): mesmo com a ficha como base, algumas parcelas saem da tabela
  //  - VPNI (quintos/décimos): pela tabela, conforme o relatório de VPNI; no período da VPNI judicial sem contribuição
  //    (dez/1999 a dez/2005, ação da ANAJUSTRA) segue a ficha
  //  - função e redutor até a data em que a função integrava a base (nov/1998): pela tabela
  //  - mês sem vencimento na ficha (opção pela FC integral, por exemplo): parcelas do cargo efetivo pela tabela
  const rg=getRegras();
  // mês quebrado do ingresso ou do desligamento pago pela tabela anterior (ex.: 9/31 do vencimento sem o reajuste): padrão devido, nos mesmos dias
  for(const l of S.res.linhas){ const e=S.espBy[l.comp];
    if(rg.padraoDevido===false||l.daTabela||!e||!e.vCheio||!bordaMes(l.comp)||!(l.v.VB>0)||!(e.inc.VB>l.v.VB+0.01)||!(e.vCheio.VB>e.inc.VB+0.01)||!padraoDevidoAplica(l.comp,RBC.r2(l.v.VB*e.vCheio.VB/e.inc.VB))) continue;
    l.vFicha=l.v; l.v=Object.assign({},l.v); for(const c of ['VB','GAJ']) if(e.inc[c]>0) l.v[c]=e.inc[c];
    l.total=RBC.r2(Object.values(l.v).reduce((a,b)=>a+b,0)); (l.ajustes=l.ajustes||[]).push('vencimento e GAJ pelo padrão devido (progressão ou reajuste pago com atraso)'); l.pssCalc=RBC.pssDevida(l.total,l.comp,rg.teto); l.dif=RBC.r2(l.pssFicha-l.pssCalc); }
  for(const l of S.res.linhas){
    if(l.daTabela||!l.fonte) continue; const e=S.espBy[l.comp]; if(!e) continue;
    const v=Object.assign({},l.v), aj=[];
    const set=(cats)=>{ for(const c of cats){ if(e.inc[c]!=null) v[c]=e.inc[c]; else delete v[c]; } };
    // (VPNI e função pela tabela só com relatório do RH: as tabelas lidas da CTC servem à conferência, não substituem a ficha)
    if(rg.vpniTabela!==false && S.rel.VPNI.some(r=>r.fonte!=='CTC') && !(l.comp>='1999-12'&&l.comp<='2005-12') && (e.v.VPNI||e.v.VPNI_JUD)){ set(['VPNI','VPNI_JUD']); aj.push('VPNI pela tabela'); }
    // quintos/décimos reconhecidos na CTC, não pagos no mês e pagos depois como exercício anterior: devidos no mês de origem
    else if(rg.vpniTabela!==false && l.comp<'1997-01' && e.vpniFuncao && e.inc.VPNI>0 && !l.v.VPNI && !l.v.VPNI_JUD && vpniPagaDepois(l.comp)){ v.VPNI=e.inc.VPNI; aj.push(`VPNI da CTC (${e.vpniFuncao.fr} da função paga na época), paga depois como exercício anterior`); }
    if(rg.fcTabela!==false && l.comp<=rg.fcAte && (e.v.FC!=null||e.v.SUBST!=null) && [...S.rel.FUNCOES,...S.rel.SUBSTITUICOES].some(r=>r.fonte!=='CTC')){ set(['FC','SUBST','REDUTOR']); aj.push('função e redutor pela tabela'); }
    // quintos judiciais antes de 12/1999: devidos conforme a CTC, ainda que a folha tenha pagado menos (administrativos: segue a ficha)
    if(rg.vpniTabela!==false && !aj.length && l.comp<'1999-12' && S.rel.VPNI.some(r=>/JUD/i.test(r.natureza||'')&&r.ini&&r.ini.slice(0,7)<=l.comp)){ const d=(e.inc.VPNI||0)+(e.inc.VPNI_JUD||0), pg=(l.v.VPNI||0)+(l.v.VPNI_JUD||0); if(d>pg+0.05){ set(['VPNI','VPNI_JUD']); aj.push('VPNI reconhecida na CTC, paga a menor na ficha'); } }
    // (função e substituição da CTC: valem no mês do exercício quando a folha pagou outro valor; diferença de até um dia no pro rata fica como a folha pagou)
    if(rg.vpniTabela!==false && !aj.length && l.comp>='2006-01' && !l.v.VPNI && !l.v.VPNI_JUD && e.inc.VPNI>0 && S.res.linhas.some(x=>x.comp>l.comp&&x.fonte&&Math.abs((x.v.VPNI||0)-e.vCheio.VPNI)<0.02)){ set(['VPNI']); aj.push('VPNI reconhecida na CTC, paga só depois'); }
    if(rg.fcTabela!==false && l.comp>='1994-07' && l.comp<=rg.fcAte && !aj.length && S.rel.FUNCOES.length && ((l.v.FC||0)>0.5||(e.inc.FC||0)>0.5) && Math.abs((e.inc.FC||0)-(l.v.FC||0))>Math.max(0.5,(e.vCheio&&e.vCheio.FC>(e.inc.FC||0)+0.5?e.vCheio.FC*0.02:0)) && (e.inc.FC!=null||!S.rel.FUNCOES.some(r=>r.ini&&r.ini.slice(0,7)<=l.comp&&(!r.fim||r.fim.slice(0,7)>=l.comp)))){ set(['FC']); aj.push('função pelo período da CTC'); }
    if(rg.fcTabela!==false && l.comp<=rg.fcAte && !aj.length && S.rel.SUBSTITUICOES.length && Math.abs((e.inc.SUBST||0)-(l.v.SUBST||0))>0.02){ set(['SUBST']); aj.push('substituição no mês do exercício (CTC)'); }
    // mês em que começa a opção pela FC integral (vencimento pago em parte; no mês seguinte, sem vencimento): também pela tabela
    const prox=S.res.linhas.find(x=>x.comp===RBC.addM(l.comp,1)), iniOpcao=prox&&prox.fonte&&!(prox.bruto&&prox.bruto.VB>0)&&l.bruto&&l.bruto.VB>0&&e.inc.VB>l.bruto.VB+0.01&&l.comp!==(fimEf()||'').slice(0,7);
    if((!(l.bruto&&l.bruto.VB>0)||iniOpcao) && e.v.VB){ set(['VB','GAJ','APJ','DIF2886','GEXTRA','REDUTOR']); for(const c of ['VPI','ATS','GAE']) if(e.inc[c]>0) v[c]=e.inc[c]; aj.push(iniOpcao?'início da opção pela função integral: cargo efetivo pela tabela':'sem vencimento na ficha: cargo efetivo pela tabela'); if(!v.AQ&&v.VB>0){ const z=vizinhoComFicha(l.comp), b=z&&z.bruto||{}; if(b.AQ>0) v.AQ=RBC.r2(v.VB*b.AQ/b.VB); } }
    // progressão paga com atraso: a folha pagou um valor de tabela de outro padrão (ou da tabela anterior) e o relatório/CTC
    // dá o padrão devido. A DIPROF usa o padrão devido (planilha "Progressão real"; 2 RBCs certificadas). Só com progressão
    // de relatório/CTC conferida, e só se o vencimento pago é valor de tabela (falta ou pro rata não disparam)
    else if(rg.padraoDevido!==false && l.v.VB>0 && e.inc.VB>l.v.VB+0.01 && ((S.reajAtraso&&!S.rel.PROGRESSAO.length&&S.reajAtraso.has(l.comp))||padraoDevidoAplica(l.comp,l.v.VB))){ set(['VB','GAJ','APJ','DIF2886','GEXTRA',...(l.v.REDUTOR?['REDUTOR']:[]),...(l.v.ATS>0&&e.inc.ATS>l.v.ATS?['ATS']:[]),...(l.v.GAE>0&&e.inc.GAE>l.v.GAE?['GAE']:[])]); aj.push('vencimento e GAJ pelo padrão devido (progressão ou reajuste pago com atraso)'); }
    // o inverso: a folha pagou acima do padrão da CTC (padrão corrigido depois, ou progressão no meio do mês paga cheia)
    else if(rg.padraoDevido!==false && e.inc.VB>0 && l.v.VB>e.inc.VB+0.01 && (padraoDevidoAplica(l.comp,e.inc.VB)||(e.vCheio&&Math.abs(e.vCheio.VB-l.v.VB)<0.02&&padraoDevidoAplica(l.comp,e.vCheio.VB)))){ set(['VB','GAJ','APJ','DIF2886','GEXTRA',...(l.v.REDUTOR?['REDUTOR']:[]),...(l.v.ATS?['ATS']:[])]); aj.push('vencimento pago acima do padrão da CTC: vale o padrão certificado'); }
    // VPI (Lei 10.698/2003) devida de abr/2016 a dez/2018 e não paga na folha a partir de ago/2016: as RBCs da DIPROF
    // emitidas desde 2025 incluem o valor da tabela (6 casos; as de 2024 não incluíam)
    // VPI devida até 31/12/2018 (STJ, REsp 2.085.675; absorção pela Lei 13.317/2016 só em 01/2019); em 07/2016 a folha pagou até o dia 20
    if(rg.vpiTabela!==false && l.comp>='2016-04' && l.comp<='2018-12' && e.inc.VPI>0 && !((l.v.VPI||0)>=e.inc.VPI-0.005)){ v.VPI=e.inc.VPI; aj.push(l.v.VPI>0?'VPI completada pela tabela':'VPI pela tabela'); }
    if(!aj.length) continue;
    const tot=RBC.r2(Object.values(v).reduce((a,b)=>a+b,0)); if(Math.abs(tot-l.total)<0.005){ continue; }
    l.vFicha=l.v; l.v=v; l.total=tot; l.ajustes=aj; l.pssCalc=RBC.pssDevida(l.total,l.comp,rg.teto); l.dif=RBC.r2(l.pssFicha-l.pssCalc);
  }
  // Exercício anterior pago com contribuição (ex.: "D.E.A.RRA-ATIVOS" de 01/2014: progressão ou reajuste de 2013 pagos
  // depois). As RBCs da DIPROF certificam o valor devido nos meses de origem (13 casos no corpus). A calculadora distribui
  // como um atrasado: a diferença entre o nível novo (primeiro mês pago no valor novo, até 3 meses antes do pagamento) e o
  // de cada mês anterior, do mais recente para trás, até esgotar o valor. Só quando a contribuição descontada no mês do
  // pagamento mostra que houve PSS sobre o valor (sobra de contribuição ≈ alíquota × valor, ±15%).
  S.passivoAuto={};
  if(rg.passivoTabela!==false){
    const PRINC=/^(D\.?E\.?A\.?\s*RRA\s*-\s*ATIVOS|DESPESA (DE )?EXERC[IÍ]CIO ANTERIOR)$/i;
    const NIV=['VB','GAJ','APJ','ATS','VPI','AQ','GAE','VPNI','DIF2886','GEXTRA'];
    const ls=S.res.linhas, idx={}; ls.forEach((l,i)=>idx[l.comp]=i);
    const porMes={}; for(const p of S.res.passivos){ if(S.ack[p.id]||!PRINC.test(p.desc.trim())||(S.manual||[]).some(m=>m.id===p.id)) continue; (porMes[p.comp]=porMes[p.comp]||[]).push(p); }
    for(const [comp,ps] of Object.entries(porMes)){
      const valor=RBC.r2(ps.reduce((a,p)=>a+p.valor,0)); if(valor<1) continue;
      const lp=ls[idx[comp]]; if(!lp||!lp.fonte) continue;
      // houve contribuição sobre o valor? (sobra de PSS no mês do pagamento)
      const al=RBC.pssDevida(lp.total+valor,comp,rg.teto)-RBC.pssDevida(lp.total,comp,rg.teto);
      if(!(al>0)||Math.abs((lp.pssFicha-lp.pssCalc)-al)>al*0.15) continue;
      // mês de início de período (ingresso ou recondução) sem remuneração na própria folha, pago na folha seguinte como
      // exercício anterior com PSS (ex.: recondução em 20/12/2016, "D.E.A.RRA-ATIVOS" em 01/2017): o valor pago é a remuneração do mês
      { const la=ls[idx[comp]-1], iniK=(iniEf()||'').slice(0,7), bordas=[iniK,...lacunasEf().map(x=>x.fim.slice(0,7))];
        if(la&&bordas.includes(la.comp)&&!(la.bruto&&la.bruto.VB>0)&&la.total>0){
          const f=valor/la.total; if(!la.vFicha) la.vFicha=la.v; la.v=Object.fromEntries(Object.entries(la.v).map(([c,x])=>[c,RBC.r2(x*f)]));
          const dif=RBC.r2(valor-Object.values(la.v).reduce((a,b)=>a+b,0)); if(dif){ const c0=Object.keys(la.v)[0]; la.v[c0]=RBC.r2(la.v[c0]+dif); }
          la.total=valor; (la.ajustes=la.ajustes||[]).push('remuneração do mês paga em '+mesTxt(comp)+' como exercício anterior com contribuição');
          // a contribuição descontada sobre o valor vai junto para o mês de origem
          lp.pssFicha=RBC.r2(lp.pssFicha-al); lp.dif=RBC.r2(lp.pssFicha-lp.pssCalc); la.pssFicha=RBC.r2((la.pssFicha||0)+al);
          la.pssCalc=RBC.pssDevida(la.total,la.comp,rg.teto); la.dif=RBC.r2(la.pssFicha-la.pssCalc);
          for(const p of ps) S.passivoAuto[p.id]={meses:[la.comp], pago:valor, nivel:la.comp};
          continue; } }
      // nível novo: mês (de 1 a 3 antes do pagamento; o próprio mês pode trazer o reajuste do ano) em que as parcelas do cargo sobem em relação ao anterior
      const nivel=l=>NIV.reduce((a,c)=>a+(l.v[c]||0),0);
      let m=-1; for(let i=idx[comp]-1;i>=Math.max(1,idx[comp]-3);i--){ const a=ls[i], b=ls[i-1]; if(a.fonte&&b.fonte&&nivel(a)-nivel(b)>0.05){ m=i; break; } }
      if(m<0) continue;
      // meses já postos no padrão devido (progressão paga com atraso): o exercício anterior é o pagamento dessa diferença;
      // neles só entra o que o padrão devido não refez (AQ, ATS…), e a distribuição para no primeiro mês antes deles
      const PD=/pelo padrão devido/, PDC=['VB','GAJ','APJ','DIF2886','GEXTRA','GAE'];
      const planejar=m=>{ const novo=ls[m]; let resto=valor; const plano=[]; let viuPD=false, paradaPD=false;
        for(let i=m-1;i>=0&&i>=m-24&&resto>0.005;i--){ const l=ls[i]; if(!l.fonte) break;
          const pd=(l.ajustes||[]).some(a=>PD.test(a)); if(pd) viuPD=true; else if(viuPD){ paradaPD=true; break; }
          const g={}; for(const c of NIV){ if(pd&&PDC.includes(c)) continue; const d=RBC.r2((novo.v[c]||0)-(l.v[c]||0)); if(d>0.005) g[c]=d; }
          if(pd&&!Object.keys(g).length) continue;
          const t=RBC.r2(Object.values(g).reduce((a,b)=>a+b,0)); if(t<0.05) break;
          if(resto>=t-0.02){ plano.push({l,g,f:1,t}); resto=RBC.r2(resto-t); }
          else { const f=resto/t; for(const c in g) g[c]=RBC.r2(g[c]*f); plano.push({l,g,f,t}); resto=0; } }
        return {novo,plano,resto,paradaPD:paradaPD||(viuPD&&resto>0.005)}; };
      let pl=planejar(m);
      // o mês logo antes do nível novo com diferença pequena (< 25% da mediana) já tinha outro aumento: o nível de referência é ele
      if(pl.plano.length>=3){ const ts=pl.plano.map(x=>x.t).sort((a,b)=>a-b), med=ts[Math.floor(ts.length/2)]; if(pl.plano[0].t<med*0.25) pl=planejar(m-1); }
      const {novo,plano,resto,paradaPD}=pl;
      if(!plano.length||(!paradaPD&&Math.abs(resto)>0.05*plano.length)) continue;
      for(const {l,g,f} of plano){ if(!l.vFicha) l.vFicha=l.v; l.v=Object.assign({},l.v); for(const [c,d] of Object.entries(g)) l.v[c]=RBC.r2((l.v[c]||0)+d);
        l.total=RBC.r2(Object.values(l.v).reduce((a,b)=>a+b,0)); (l.ajustes=l.ajustes||[]).push('exercício anterior pago em '+mesTxt(comp)+(f<1?' (parte do mês)':''));
        l.pssCalc=RBC.pssDevida(l.total,l.comp,rg.teto); l.dif=RBC.r2(l.pssFicha-l.pssCalc); }
      for(const p of ps) S.passivoAuto[p.id]={meses:plano.map(x=>x.l.comp).sort(), pago:valor, nivel:novo.comp};
    }
  }
  aplicarAQ();
  // 13º recalculado sobre a remuneração final do mês-base
  for(const g of S.res.gns){ if(g.daFicha) continue; const lb=S.res.linhas.find(x=>x.comp===g.baseComp); if(!lb) continue;
    let b=lb.total; if(g.obs==='sem VPI') b=RBC.r2(b-(lb.v.VPI||0)-(lb.v.VPI_DED||0)); g.base=b; g.valor=RBC.r2(b*g.avos/12); }
  // mês de ingresso ou de desligamento sem ficha (ex.: posse em 30/06, primeira ficha em julho): o proporcional costuma vir
  // na folha seguinte; se nada foi ligado ao mês, a RBC usa a tabela pelos dias de exercício
  const ls=S.res.linhas, bordas=[ls[0],ls[ls.length-1]];
  for(const l of bordas){
    if(!l||l.fonte||l.daTabela||Math.abs(l.total)>0.005) continue; const e=S.espBy[l.comp]; if(!e) continue;
    l.v=Object.assign({},e.inc);
    // AQ e VPNI (sem tabela própria): como nos demais meses sem ficha, vêm do mês com ficha mais próximo
    const viz=vizinhoComFicha(l.comp);
    if(viz){ const b=viz.bruto||{}; if(b.AQ>0&&b.VB>0&&l.v.VB&&!l.v.AQ) l.v.AQ=RBC.r2(l.v.VB*b.AQ/b.VB); if(!l.v.VPNI&&!l.v.VPNI_JUD) for(const c of ['VPNI','VPNI_JUD']) if(viz.v[c]&&!l.v[c]&&e.v.VB) l.v[c]=RBC.r2(viz.v[c]*l.v.VB/(e.vCheio&&e.vCheio.VB||l.v.VB)); }
    l.total=RBC.r2(Object.values(l.v).reduce((a,b)=>a+b,0)); l.daTabela=true; l.borda=true;
    l.pssCalc=RBC.pssDevida(l.total,l.comp);
  }
  // com ficha: 13º cuja base é o mês quebrado do ingresso, ou do ano do desligamento: remuneração do mês inteiro (3 RBCs de 2025)
  if(S.recs.length){ const cheio=(l,semVPI)=>{ const e=S.espBy[l.comp]; if(!e||!e.vCheio||!(e.vCheio.VB>0)||!(l.v.VB>0)||!(e.vCheio.VB>l.v.VB+0.01)) return null;
      const f=e.vCheio.VB/l.v.VB, z=l===S.res.linhas[0]?S.res.linhas[1]:S.res.linhas[S.res.linhas.length-2]; let t=0;
      for(const c in l.v) if(!(semVPI&&/^VPI/.test(c))) t+=e.vCheio[c]>0?e.vCheio[c]:c==='AQ'&&z&&z.v.AQ>0&&z.v.VB>0?RBC.r2(e.vCheio.VB*z.v.AQ/z.v.VB):RBC.r2(l.v[c]*f); return RBC.r2(t); };
    const l0=S.res.linhas[0], l1=S.res.linhas[S.res.linhas.length-1];
    for(const g of S.res.gns){ if(g.daFicha) continue; let b=null, lb=null;
      if(l0&&g.baseComp===l0.comp&&l0.comp===(iniEf()||'').slice(0,7)&&+iniEf().slice(8)>1) lb=l0;
      else if(l1&&g.ano===l1.comp.slice(0,4)&&l1.comp===(fimEf()||'').slice(0,7)&&g.ano>='2003') lb=l1;
      if(lb&&(b=cheio(lb,g.obs==='sem VPI'))){ g.baseComp=lb.comp; g.base=b; g.valor=RBC.r2(b*g.avos/12); g.obs=(g.obs?g.obs+'; ':'')+'base: mês inteiro'; } } }
  // 13º do ano do desligamento: remuneração do mês da exoneração, integral (Lei 8.112, art. 65), como faz a DIPROF
  { const lf=ls[ls.length-1], fim=fimEf();
    if(lf&&lf.borda&&fim&&lf.comp===fim.slice(0,7)){ const dv=rg.tabelaDias!==false&&lf.comp>='1994-07'?new Date(+lf.comp.slice(0,4),+lf.comp.slice(5,7),0).getDate():RBC.divisor(lf.comp), dF=Math.min(+fim.slice(8,10),dv);
      const g=S.res.gns.find(x=>x.ano===lf.comp.slice(0,4)&&!x.daFicha);
      if(g&&dF>0&&dF<dv){ g.baseComp=lf.comp; g.base=RBC.r2(lf.total*dv/dF); g.valor=RBC.r2(g.base*g.avos/12); g.obs=(g.obs?g.obs+'; ':'')+'base: mês do desligamento integral'; } } }
}
// Meses do período sem ficha enviada: a RBC usa a remuneração esperada pela tabela (marcada na planilha). Regra editável.
function vizinhoComFicha(k){
  const ls=S.res.linhas.filter(l=>l.fonte&&l.bruto&&l.bruto.VB>0); let best=null, bd=1e9;
  const n=x=>+x.slice(0,4)*12+ +x.slice(5,7);
  for(const l of ls){ const d=Math.abs(n(l.comp)-n(k)); if(d<bd){ bd=d; best=l; } }
  return best;
}
function aplicarSemFicha(){
  if(!S.res||!S.esp||!getRegras().semFichaTabela) return;
  for(const l of S.res.linhas){
    if(l.fonte||l.daTabela||Math.abs(l.total)>0.005) continue; const e=S.espBy[l.comp]; if(!e) continue;
    l.v=Object.assign({},e.inc);
    // parcelas sem tabela (AQ, VPNI): repete o mês com ficha mais próximo (AQ como percentual do vencimento)
    const viz=vizinhoComFicha(l.comp);
    if(viz){ const b=viz.bruto||{}; if(b.AQ>0&&b.VB>0&&l.v.VB&&!l.v.AQ) l.v.AQ=RBC.r2(l.v.VB*b.AQ/b.VB);
      if(!l.v.VPNI&&!l.v.VPNI_JUD) for(const c of ['VPNI','VPNI_JUD']) if(viz.v[c]) l.v[c]=viz.v[c]; }   // a esperada já pode trazer a VPNI (judicial ou não)
    l.total=RBC.r2(Object.values(l.v).reduce((a,b)=>a+b,0)); l.daTabela=true; l.semFicha=true;
    l.pssCalc=RBC.pssDevida(l.total,l.comp);
  }
  const ini=iniEf(), fim=fimEf(), dm=k=>new Date(+k.slice(0,4),+k.slice(5,7),0).getDate();
  for(const g of S.res.gns){ if(g.daFicha) continue; const lb=S.res.linhas.find(x=>x.comp===g.baseComp); if(!lb||!(lb.semFicha||(!S.recs.length&&lb.daTabela))) continue;
    let b=lb.total;
    // base do 13º é o mês cheio: se o mês-base é o do ingresso ou do desligamento, desfaz o pro rata (ingresso em 13/12 → base = mês integral, não os 19/31)
    { const n=dm(lb.comp); let dias=n; if(ini&&lb.comp===ini.slice(0,7)) dias=n-(+ini.slice(8,10))+1; if(fim&&lb.comp===fim.slice(0,7)) dias=Math.min(dias,+fim.slice(8,10));
      if(dias<n&&dias>0&&!S.recs.length) b=RBC.r2(b*n/dias); }
    // sem ficha: a DIPROF usa a remuneração integral na situação do fim do mês-base (progressão em 13/12 → 13º no padrão novo)
    { const e=S.espBy[lb.comp]; if(!S.recs.length&&e&&e.totalCheio>0&&Math.abs(e.totalCheio-b)>0.005&&!(fim&&lb.comp===fim.slice(0,7))) b=e.totalCheio; } if(g.obs==='sem VPI') b=RBC.r2(b-(lb.v.VPI||0)-(lb.v.VPI_DED||0)); g.base=b; g.valor=RBC.r2(b*g.avos/12); }
}
// Regime de previdência complementar (Funpresp): a base de contribuição ao RPPS é limitada ao teto do RGPS
// (Lei 12.618/2012, art. 3º). A RBC registra o menor valor entre a remuneração e o teto, inclusive no 13º.
function tetoRGPS(k){ const d=k+'-15'; const p=(BASE.par||[]).find(x=>x[0]==='TETO_RGPS'&&x[1]<=d&&x[2]>=d); return p?p[3]:null; }
function aplicarTeto(){
  const desde=getRegras().tetoDesde; if(!S.res||!desde) return;
  for(const l of S.res.linhas){
    if(l.comp<desde) continue; const t=tetoRGPS(l.comp); if(t==null) continue;
    l.tetoRGPS=t; if(l.total>t){ l.totalSemTeto=l.total; l.total=t; }
    l.pssCalc=RBC.pssDevida(l.total,l.comp,true); if(l.fonte) l.dif=RBC.r2(l.pssFicha-l.pssCalc);
  }
  for(const g of S.res.gns){ if(g.depois<desde) continue; const t=tetoRGPS(g.depois); if(t==null) continue; g.tetoRGPS=t; if(g.valor>t){ g.valorSemTeto=g.valor; g.valor=t; } }
}
// Totais da conferência refeitos depois dos ajustes da página (teto, tabela, mês sem ficha): o resumo do núcleo é
// calculado antes deles e ficava com a contribuição sobre a remuneração sem teto.
function totaisConferencia(){
  const R=S.res; if(!R) return; let f=0,c=0;
  for(const l of R.linhas){ const cf=l.conferir&&l.fonte; if(cf){ f+=l.pssFicha; c+=l.pssCalc; } l.acumDif=cf?RBC.r2(f-c):null; }   // mês sem ficha não tem desconto a comparar
  R.resumo={pssFicha:RBC.r2(f),pssCalc:RBC.r2(c),dif:RBC.r2(f-c)};
  // ano conferido só pelos meses com ficha; ano sem nenhum mês com ficha não é verificável
  for(const a of R.porAno||[]){ const ls=R.linhas.filter(l=>l.comp.startsWith(a.ano)&&l.conferir&&l.fonte); a.conferir=a.conferir&&ls.length>0; a.pssFicha=RBC.r2(ls.reduce((s,l)=>s+l.pssFicha,0)); a.pssCalc=RBC.r2(ls.reduce((s,l)=>s+l.pssCalc,0)); a.dif=RBC.r2(a.pssFicha-a.pssCalc); }
}
// ------------------------------------------------------------ certidão complementar de gratificação natalina
// Modelo da DIPROF: "Certifico, em complementação à Relação das Remunerações de Contribuições emitida em …, que o(a)
// servidor(a) …, CPF …, recebeu por este Tribunal, a título de Gratificação Natalina (considerando-se apenas as parcelas
// que compunham a base do recolhimento previdenciário mensal), os seguintes valores: …. Certifico ainda que não houve
// recolhimento de contribuição previdenciária sobre esses valores."
const UN=['','um','dois','três','quatro','cinco','seis','sete','oito','nove','dez','onze','doze','treze','quatorze','quinze','dezesseis','dezessete','dezoito','dezenove'];
const DZ=['','','vinte','trinta','quarenta','cinquenta','sessenta','setenta','oitenta','noventa'];
const CT=['','cento','duzentos','trezentos','quatrocentos','quinhentos','seiscentos','setecentos','oitocentos','novecentos'];
function ext999(n){ if(n===100) return 'cem'; const c=Math.floor(n/100), r=n%100, p=[]; if(c) p.push(CT[c]); if(r<20){ if(r) p.push(UN[r]); } else { p.push(DZ[Math.floor(r/10)]+(r%10?' e '+UN[r%10]:'')); } return p.join(' e '); }
function extInt(n){
  if(n===0) return 'zero';
  const g=[]; let x=n; while(x>0){ g.push(x%1000); x=Math.floor(x/1000); }
  const nomes=[['',''],['mil','mil'],['milhão','milhões'],['bilhão','bilhões']], partes=[];
  for(let i=g.length-1;i>=0;i--){ const v=g[i]; if(!v) continue; let t=i===1&&v===1?'mil':ext999(v)+(i?' '+nomes[i][v>1?1:0]:''); partes.push({t,v,i}); }
  return partes.map((p,j)=>{ if(j===0) return p.t; const ult=j===partes.length-1; return ((ult&&(p.v<100||p.v%100===0))?' e ':' ')+p.t; }).join('');
}
const MOEDAS={'Cr$':['cruzeiro','cruzeiros'],'CR$':['cruzeiro real','cruzeiros reais'],'R$':['real','reais'],'Cz$':['cruzado','cruzados'],'NCz$':['cruzado novo','cruzados novos']};
function porExtenso(v,moeda){
  const [s1,sp]=MOEDAS[moeda]||MOEDAS['R$']; const n=Math.floor(Math.round(v*100)/100+1e-9), c=Math.round((v-n)*100);
  let t='';
  if(n){ t=extInt(n); t+=(n%1000000===0?' de ':' ')+(n===1?s1:sp); }
  if(c){ t+=(n?' e ':'')+extInt(c)+' '+(c===1?'centavo':'centavos')+(n?'':' de '+s1); }
  return t||'zero '+sp;
}
const moedaAno = y => moedaDe(y+'-12');
function textoCertidaoGN(){
  const g=(S.gnCert||[]).filter(x=>x.valor>0); if(!g.length) return '';
  const cv=id=>{ const el=$(id); return el?el.value.trim():''; };
  const nome=cv('c_nome')||$('nome').value.trim()||'[nome]';
  const num=(S.ctc&&S.ctc.ctcNumero)||'[número]', cpf=cv('c_cpf')||(S.ctc&&S.ctc.cpf)||'[CPF]', data=cv('c_data')||'[data]';
  const itens=g.map(x=>{ const m=moedaAno(x.ano); return `${m} ${fmt.format(x.valor)} (${porExtenso(x.valor,m)}) em ${x.ano}`; });
  const lista=itens.length>1?itens.slice(0,-1).join('; ')+' e '+itens[itens.length-1]:itens[0];
  return `Certifico, em complementação à Relação das Remunerações de Contribuições emitida em ${data}, referente à Certidão de Tempo de Contribuição nº ${num}, que o(a) ${$('cargo').value==='MAGISTRADO'?'magistrado(a)':'servidor(a)'} ${nome}, CPF ${cpf}, recebeu por este Tribunal Regional do Trabalho, a título de Gratificação Natalina (considerando-se apenas as parcelas que compunham a base do recolhimento previdenciário mensal), os seguintes valores: ${lista}. Certifico ainda que não houve recolhimento de contribuição previdenciária sobre esses valores. Nada mais.`;
}
// ------------------------------------------------------------ benefício especial (Lei 12.618/2012, art. 3º, § 2º)
// Base = remuneração que serviu de base a contribuição efetivamente mantida, desde 07/1994. Períodos com contribuição
// devolvida ao servidor contam para a RBC e a média, mas não para o benefício especial (prática da DIPROF).
const ano4 = y => y.length===4 ? y : (+y < 50 ? '20' : '19') + y;
function devolDaFicha(recs){
  const out=[];
  for(const r of recs){
    const d=String(r.desc||'').toUpperCase();
    if(!/DEVOLU|RESTITU/.test(d) || !/PSS|PREVID|CONTRIB|RPPS/.test(d)) continue;
    const m=/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:-|A|ATÉ|ATE)\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(d);
    const MS=['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'], p2=x=>String(x).padStart(2,'0');
    const mm=/\b(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\/(\d{2,4})\s*(?:-|A|ATÉ|ATE)\s*(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\/(\d{2,4})/.exec(d);
    let ini='', fim='';
    if(m){ const yf=ano4(m[6]), yi=m[3]?ano4(m[3]):yf; ini=`${yi}-${p2(m[2])}-${p2(m[1])}`; fim=`${yf}-${p2(m[5])}-${p2(m[4])}`; }
    else if(mm){ const ki=ano4(mm[2])+'-'+p2(MS.indexOf(mm[1])+1), kf=ano4(mm[4])+'-'+p2(MS.indexOf(mm[3])+1); ini=ki+'-01'; fim=ultimoDia(kf); }
    // só a devolução de 01/07 a 24/10/1994 é integral pela prática da DIPROF; as demais (ex.: dez/1998–jan/2000, ações judiciais)
    // podem ser parciais e entram desmarcadas, para a DIPROF decidir
    const integral = ini==='1994-07-01' && fim==='1994-10-24';
    out.push({ini, fim, obs:`${r.desc} (pago em ${mesTxt(r.comp)}, ${rs(Math.abs(r.v))})`, origem:'ficha', semPeriodo:!ini, aplicar:integral});
  }
  return out;
}
function fracDevolvida(k){
  const n=new Date(+k.slice(0,4),+k.slice(5,7),0).getDate(); let dias=0;
  for(let d=1; d<=n; d++){ const dt=k+'-'+String(d).padStart(2,'0'); if(S.devol.some(p=>p.aplicar!==false&&p.ini&&p.fim&&p.ini<=dt&&dt<=p.fim)) dias++; }
  return {dias, n};
}
// dias do mês corrido, como na RBC da DIPROF (out/1994: 7/31)
function baseBE(l){ if(!naMedia(l.comp)) return null; const {dias,n}=fracDevolvida(l.comp); return RBC.r2(l.total*(n-dias)/n); }

// leitura por ano: a contribuição é descontada no mês do pagamento, então atrasados deslocam valores entre meses;
// o ano é a unidade de conferência e o mês só aponta onde olhar.
function anosConf(R){
  const out={}; const catOf=r=>(S.cats[r.cod+'|'+r.desc])||RBC.classify(r.cod,r.desc);
  for(const l of R.linhas){ const y=l.comp.slice(0,4); const a=out[y]||(out[y]={ano:y,dif:0,calc:0,ficha:0,nConf:0,semFicha:0,causas:[]});
    if(!l.fonte){ a.semFicha++; continue; } if(!l.conferir) continue; a.nConf++; a.dif+=l.dif; a.calc+=l.pssCalc; a.ficha+=l.pssFicha; }
  const soma={}, rest={}; const add=(y,k,v)=>{ (soma[y]=soma[y]||{})[k]=((soma[y]||{})[k]||0)+v; };
  for(const r of S.recs){ if(r.folha==='G') continue; const c=catOf(r); const y=String(r.ano); if(!out[y]) continue;
    if(c==='GAS' && !R.regras.gas && r.comp>='2008-12' && r.comp<='2019-10') add(y,'GAS',r.v);   /* PSS sobre a GAS só até 30/10/2019 (anotação 9 da DIPROF) */ if(c==='GAS') add('_','GAS_ALGUM',1); if(c==='AQ_TREIN' && (R.regras.aqTrein===false || (R.regras.aqTrein==='ficha' && !(R.aqTreinAnos||{})[y]))) add(y,'AQ_TREIN',r.v); if(c==='CLASSIFICAR') add(y,'CLASSIFICAR',r.v); if(c==='PSS' && r.v>0.005){ add(y,'REST',r.v); (rest[y]=rest[y]||new Set()).add(mesTxt(r.comp)); } }
  for(const y in out){ const a=out[y]; a.dif=RBC.r2(a.dif); a.verif=a.nConf>0; a.ok=!a.verif || Math.abs(a.dif)<=Math.max(5,0.01*a.calc);
    const sy=soma[y]||{};
    if(sy.GAS>0.005) a.causas.push(`houve contribuição sobre ${rs(sy.GAS)} de GAS, que a regra atual deixa fora da RBC (cerca de ${rs(sy.GAS*0.11)} de contribuição)`);
    if(sy.AQ_TREIN>0.005) a.causas.push(`houve ${rs(sy.AQ_TREIN)} de AQ-Treinamento, fora da RBC pela regra atual`);
    if(sy.REST) a.causas.push(`houve devolução de ${rs(sy.REST)} de contribuição (${[...rest[y]].join(', ')})${y>'2019'&&(soma._||{}).GAS_ALGUM?' — provável restituição do PSS sobre a GAS de 16/04/2014 a 30/10/2019 (anotação 9 da DIPROF)':''}`);
    if(sy.CLASSIFICAR) a.causas.push(`há ${rs(sy.CLASSIFICAR)} em rubricas não reconhecidas`);
    const pas=R.passivos.filter(p=>p.comp.startsWith(y) && !/ISEN/i.test(p.desc));
    if(pas.length){ const t=pas.reduce((s,p)=>s+p.valor,0); a.causas.push(`houve ${rs(t)} em passivos/exercícios anteriores sem isenção de PSS (${[...new Set(pas.map(p=>mesTxt(p.comp)))].join(', ')}), cuja contribuição não corresponde a meses da RBC`); }
    for(const p of R.pend) if(p.comp.startsWith(y)) a.causas.push(`${rs(p.valor)} de ${nome(p.cat).toLowerCase()} pago em ${mesTxt(p.comp)} ${S.ack[p.id]?'desconsiderado':pendAutoMotivo(p)?'fora da RBC (resolvido pela calculadora)':'ainda sem mês de referência'}`);
    for(const k in S.ignorar) if(k.startsWith(y)) a.causas.push(`${rs(S.ignorar[k].valor)} de ${nome(S.ignorar[k].cat).toLowerCase()} pago em ${mesTxt(S.ignorar[k].comp)} foi desconsiderado`);
    if(a.semFicha) a.causas.push(`${a.semFicha} mês(es) sem ficha`);
  }
  return out;
}
// valores sem mês que a própria calculadora resolve (ficam listados em "Ajustes da RBC")
function pendAutoMotivo(p){
  const R=S.res;
  // VPI de ago/2016 a dez/2018 paga depois (ex.: passivo de 10/2024): com "VPI pela tabela", esses meses já têm a VPI
  if(p.cat==='VPI'&&p.comp>='2019-01'&&getRegras().vpiTabela!==false&&R.linhas.some(l=>l.comp>='2016-08'&&l.comp<='2018-12'&&l.v&&l.v.VPI>0))
    return 'VPI de ago/2016 a dez/2018 paga depois: a RBC já tem a VPI nesses meses (regra "VPI pela tabela")';
  // VPI sem mês paga entre 07/2016 e 12/2018 num mês que a regra já completou pela tabela
  if(p.cat==='VPI'&&p.comp>='2016-07'&&p.comp<='2018-12'&&getRegras().vpiTabela!==false){ const l=R.linhas.find(x=>x.comp===p.comp); if(l&&(l.ajustes||[]).some(a=>/^VPI (pela|completada)/.test(a))) return 'VPI do mês já completada pela tabela (regra "VPI pela tabela")'; }
  // AQ do mês já calculado pelo percentual, ou atrasado levado aos meses anteriores ao primeiro mês inteiro
  if(p.cat==='AQ'&&S.aqPct&&S.aqPct.size&&getRegras().aqPct!==false&&(S.aqPct.has(p.comp)||p.comp<[...S.aqPct].sort()[0])) return 'AQ do mês já calculado pelo percentual sobre o vencimento (regra "AQ pelo percentual")';
  return '';
}
function contagens(){
  const R=S.res; if(!R) return null;
  const inv=RBC.inventario(S.recs,S.cats);
  // antes do corte da tabela, atrasados e pendências não afetam a RBC (os valores saem da tabela)
  const ate=S.esp?(getRegras().tabelaAte||''):''; const vale=k=>!ate||k>ate;
  const parc=[]; for(const l of R.log) if(l.tipo==='retroativo') for(const a of l.aloc) if(a.fracao<1&&vale(a.comp)) parc.push({cat:l.cat,pagoEm:l.pagoEm,...a});
  const anos=anosConf(R); const sit={};
  for(const l of R.linhas){ const a=anos[l.comp.slice(0,4)];
    sit[l.comp]= (!l.fonte&&(l===R.linhas[0]||l===R.linhas[R.linhas.length-1]))?'nv' : !l.fonte?'none' : !l.conferir?'nv' : Math.abs(l.dif)<=0.5?'ok' : (a.ok?'comp':'att'); }
  const lv=Object.values(anos).filter(a=>a.verif);
  const cmp=S.cmp||[]; const divMes=new Set(cmp.filter(m=>m.itens.length).map(m=>m.comp));
  return { naoRec:inv.filter(e=>e.cat==='CLASSIFICAR'), inv, pend:R.pend.filter(p=>!S.ack[p.id]&&vale(p.comp)&&!pendAutoMotivo(p)), pendAuto:R.pend.filter(p=>!S.ack[p.id]&&pendAutoMotivo(p)).map(p=>({...p,auto:pendAutoMotivo(p)})), pendTodos:R.pend, parc, sit, anos, divMes,
    anosVerif:lv.length, anosOk:lv.filter(a=>a.ok).length, anosAtt:lv.filter(a=>!a.ok),
    none:R.linhas.filter(l=>sit[l.comp]==='none'&&!l.daTabela).length, nv:Object.values(sit).filter(x=>x==='nv').length, att:lv.filter(a=>!a.ok).length };
}

// ------------------------------------------------------------ navegação
function irPara(n){
  if(n>1 && !S.res) return;
  S.etapa=n;
  document.querySelectorAll('.etapa').forEach(s=>s.classList.toggle('on', s.id==='e'+n));
  window.scrollTo({top:0});
  renderTudo();
  const h=document.querySelector('#e'+n+' h2'); if(h){ h.setAttribute('tabindex','-1'); h.focus({preventScroll:true}); }
}
document.querySelectorAll('#trilho li').forEach(li=>li.querySelector('button').onclick=()=>irPara(+li.dataset.e));
$('voltar').onclick=()=>irPara(Math.max(1,S.etapa-1));
$('avancar').onclick=()=>{ if(S.etapa<2) irPara(2); else $('x_rbc').click(); };

function etapa1Status(){
  const nInc=S.rel.PROGRESSAO.filter(r=>r.origem==='incerta'&&!r.revogada).length;
  if(S.lendo) return 'Lendo os arquivos… a calculadora preenche os dados e abre a conferência sozinha.';
  const temArq=S.recs.length||S.relArqs.length||S.anteriores.length;
  if(!temArq) return 'Arraste a pasta do processo: a calculadora separa os arquivos, preenche os dados e abre a conferência.';
  if(!$('cargo').value) return 'Os arquivos não indicaram o cargo: escolha-o abaixo.';
  if(!S.recs.length&&!S.rel.PROGRESSAO.length) return 'Falta a ficha financeira ou a CTC com a progressão: arraste os arquivos que faltam.';
  if(!iniEf()) return 'Os arquivos não indicaram o ingresso: informe a data de posse abaixo.';
  if(!S.esp&&S.res) return 'RBC calculada; remuneração esperada não calculada: confira o cargo e a progressão (a CTC pode ser de outro cargo). A RBC sai da ficha mesmo assim.';
  if(nInc) return `${nInc} linha(s) da progressão com classe/padrão a conferir${S.res?'':' (a ficha ajuda a confirmar)'}.`;
  return S.esp?`Remuneração esperada calculada para ${S.esp.linhas.length} meses.`:'Confira os dados abaixo.';
}
function renderGNCert(){
  const box=$('gnCertBox'); if(!box) return; const g=(S.gnCert||[]).filter(x=>x.valor>0);
  box.hidden=!g.length; if(!g.length) return;
  $('gnCertTab').innerHTML=`<div class="tw"><table><thead><tr><th class="l">Ano</th><th>Avos</th><th>Base (mês)</th><th>Valor</th></tr></thead><tbody>${g.map(x=>`<tr><td class="l">${x.ano}</td><td>${x.avos}/12</td><td>${mesTxt(x.baseComp)}</td><td>${moedaAno(x.ano)} ${fmt.format(x.valor)}</td></tr>`).join('')}</tbody></table></div>`;
  const t=textoCertidaoGN(); if(!$('gnCertTxt').dataset.editado) $('gnCertTxt').value=t;
}
$('gnCertTxt').addEventListener('input',()=>{ $('gnCertTxt').dataset.editado='1'; });
$('gnCertCopiar').onclick=async()=>{ try{ await navigator.clipboard.writeText($('gnCertTxt').value); $('gnCertMsg').textContent='Copiado.'; }catch(e){ $('gnCertTxt').select(); $('gnCertMsg').textContent='Selecione e copie (Ctrl+C).'; } };
function renderTudo(){
  preencherCert(); renderGNCert(); renderCmpAnterior();
  const C=contagens();
  const nInc=S.rel.PROGRESSAO.filter(r=>r.origem==='incerta'&&!r.revogada).length;
  const nRes=C?resolverItens(C).length:0;
  document.querySelectorAll('#trilho li').forEach(li=>{
    const n=+li.dataset.e; li.classList.toggle('atual', n===S.etapa); li.classList.toggle('feito', n<S.etapa);
    const b=li.querySelector('button'); b.disabled = n>1 && !S.res;
    if(n===S.etapa) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current');
    li.classList.toggle('alerta', !!((n===1 && ((!$('cargo').value&&(S.recs.length||S.relArqs.length)) || nInc || (S.esp&&S.esp.avisos.length))) || (C && n===2 && (nRes || C.att))));
  });
  $('voltar').hidden = S.etapa===1;
  $('avancar').disabled = S.etapa>=2 && !S.res;
  $('avancar').textContent = S.etapa===2 ? 'Baixar RBC em Excel' : 'Conferir e emitir';
  let st='';
  if(S.etapa===1) st=etapa1Status();
  else if(!S.recs.length&&!S.res) st='Envie a ficha financeira.';
  else if(!S.recs.length) st=(nRes?`${nRes} item(ns) a resolver. `:'')+'RBC calculada pela tabela, sem ficha: confira classe, padrão, AQ e 13,23%.';
  else if(!S.res) st='Confira as datas de ingresso e desligamento na etapa 1.';
  else st=(nRes?`${nRes} item(ns) a resolver. `:'')+(C.att?`${C.att} ano(s) com diferença na contribuição. `:'Contribuição conferida. ')+(S.cmp?`${C.divMes.size} mês(es) com pagamento diferente do esperado.`:'');
  $('barraSt').textContent=st;
  { const temEsp=!!$('especialidade').value; $('espDesde').disabled=!temEsp; if(!temEsp) $('espDesde').value=''; $('espAjuda').textContent=temEsp?'Em branco = data de posse':'Escolha a especialidade para informar'; }
  $('inicioDica').textContent=$('inicio').value&&$('inicio').value<'1994-07-01'?'Antes de 07/1994: moeda da época, fora da média':'Data de posse';
  renderArquivos(); renderCobertura(); renderPrevia();
  { const n=S.rel.PROGRESSAO.length+S.rel.FUNCOES.length+S.rel.SUBSTITUICOES.length+S.rel.ATS.length+S.rel.VPNI.length; $('tabelasResumo').textContent=nInc?`(${nInc} linha(s) a conferir)`:n?`(${n} linha(s) lidas)`:'(nenhuma: deduzidas da ficha)'; if(nInc) $('tabelasBox').open=true; }
  $('r_gasAte').disabled=$('r_gas').checked;
  if(S.etapa===2&&C) renderConferencia(C);
  $('x_rbc').disabled=!S.res;
}
function renderPrevia(){
  const el=$('previa'); if(!el) return;
  if(!S.esp){ el.innerHTML=''; return; }
  const av=S.esp.avisos;
  el.innerHTML=`<div class="aviso ${av.length?'att':'ok'}"><span class="ic">${av.length?'!':'✓'}</span><div>Remuneração esperada calculada de ${mesTxt(S.esp.linhas[0].comp)} a ${mesTxt(S.esp.linhas[S.esp.linhas.length-1].comp)}.${av.length?' Atenção: '+av.map(a=>esc(a.texto)+' ('+faixas(a.meses)+')').join('; ')+'.':''}</div></div>`;
}

// ------------------------------------------------------------ arquivos da ficha, cobertura e rubricas
function renderArquivos(){
  $('files').innerHTML = S.arquivos.map(a=>`<li><span class="sit ${a.erro?'att':'ok'}">${esc(a.nome)}</span><span class="q">${a.erro?esc(a.erro):esc(a.anos)+(a.dup?` · ${a.dup} lançamentos repetidos ignorados`:'')}</span></li>`).join('')
    + (S.arquivos.length?`<li><button class="btn link" id="limpar">Remover todos os arquivos da ficha</button></li>`:'');
  if($('limpar')) $('limpar').onclick=()=>{ S.arquivos=[];S.recs=[];S.refs={};S.res=null; S.devol=S.devol.filter(p=>p.origem!=='ficha'); calc(); };
}
function faixas(lista){ const fx=[]; for(const k of [...lista].sort()){ const u=fx[fx.length-1]; if(u && RBC.addM(u[1],1)===k) u[1]=k; else fx.push([k,k]); } return fx.map(f=>f[0]===f[1]?mesTxt(f[0]):mesTxt(f[0])+' a '+mesTxt(f[1])).join(', '); }
function renderCobertura(){
  const el=$('cobertura'); if(!S.res){ el.innerHTML=S.recs.length?'<div class="aviso att"><span class="ic">!</span><div>Confira as datas de ingresso e desligamento na etapa 1.</div></div>':''; return; }
  const ls=S.res.linhas, ehBorda=l=>l===ls[0]||l===ls[ls.length-1];
  const avIni=S.iniInfo&&!$('inicio').value?`<div class="aviso att"><span class="ic">!</span><div>Ingresso deduzido da ficha: <b>${brData(S.iniInfo.data)}</b> (vencimento de ${mesTxt(S.iniInfo.comp)} pago por ${S.iniInfo.dias}/${S.iniInfo.dv} do mês seguinte). Confira com o processo e, se for outro, informe na etapa 1.</div></div>`:'';
  const av=S.avulsos||[], avDentro=av.filter(k=>k<=ls[ls.length-1].comp), avFim=av.length&&(avDentro.length||!$('fim').value)?`<div class="aviso ${avDentro.length?'att':'info'}"><span class="ic">${avDentro.length?'!':'i'}</span><div>A ficha traz ${faixas(av)} só com lançamento avulso (ex.: férias pagas adiantadas), sem vencimento nem contribuição. ${avDentro.length?`O desligamento informado (${brData(fimEf())}) inclui ${faixas(avDentro)} na RBC pela tabela: se a folha desse mês ainda não foi paga, ajuste a data na etapa 1.`:`A RBC vai até ${mesTxt(ls[ls.length-1].comp)}, a última folha com remuneração. Se houve desligamento depois disso, informe a data na etapa 1.`}</div></div>`:'';
  // mês de ingresso/desligamento sem ficha, mas com valor ligado a ele (atrasado da folha seguinte), não é falta de ficha
  const sem=ls.filter(l=>!l.fonte&&!l.daTabela&&!(ehBorda(l)&&Math.abs(l.total)>0.005)).map(l=>l.comp);
  const tab=ls.filter(l=>!l.fonte&&l.daTabela&&!l.borda).map(l=>l.comp), borda=ls.filter(l=>!l.fonte&&(l.borda||(ehBorda(l)&&!l.daTabela&&Math.abs(l.total)>0.005)));
  const semBorda=sem.filter(k=>ehBorda(ls.find(l=>l.comp===k))), semMeio=sem.filter(k=>!semBorda.includes(k));
  if(!S.recs.length){ el.innerHTML=`<div class="aviso info"><span class="ic">i</span><div>Sem ficha financeira: toda a RBC, de ${mesTxt(ls[0].comp)} a ${mesTxt(ls[ls.length-1].comp)}, sai da tabela de remuneração, pela classe e padrão da etapa 1, com pro rata pelos dias de exercício no ${ls.length>1?'primeiro e no último mês':'mês'}. Função e substituição só entram com opção pela contribuição: lance em "Ajustes da RBC" se for o caso.</div></div>`; return; }
  const avResc=S.rescisao?`<div class="aviso info"><span class="ic">i</span><div>A folha de ${mesTxt(S.rescisao)} traz os dias trabalhados até o desligamento (${brData(fimEf())}): entrou na RBC como ${mesTxt(fimEf().slice(0,7))}.</div></div>`:'';
  const mV=ls.filter(l=>(l.ajustes||[]).some(t=>/^VPNI da CTC/.test(t))).map(l=>l.comp), avVpni=mV.length?`<div class="aviso att"><span class="ic">!</span><div>VPNI reconhecida na CTC e não paga em ${faixas(mV)}, mas paga depois como exercício anterior: entrou na RBC desses meses como ${esc(S.espBy[mV[0]].vpniFuncao.fr)} da função paga na época. Não há tabela de quintos antes de 1997; confira o valor.</div></div>`:'';
  el.innerHTML = avIni + avFim + avResc + avVpni + (borda.length?`<div class="aviso info"><span class="ic">i</span><div>${borda.map(l=>`${mesTxt(l.comp)} (${l===ls[0]?'mês de ingresso':'mês de desligamento'}) não tem ficha própria: ${l.borda?'a RBC usa a tabela pelos dias de exercício':'o valor veio como atrasado na folha seguinte'}.`).join(' ')} Confira o detalhe do mês no mapa mês a mês.</div></div>`:'') + (semBorda.length?`<div class="aviso info"><span class="ic">i</span><div>${semBorda.map(mesTxt).join(' e ')} (início ou fim do período) não tem ficha própria. O proporcional costuma vir na folha seguinte; com a progressão informada na etapa 1, a RBC usa a tabela pelos dias de exercício.</div></div>`:'') + (tab.length?`<div class="aviso info"><span class="ic">i</span><div>Sem ficha em <b>${faixas(tab)}</b>: a RBC desses meses sai da tabela de remuneração (classe e padrão da etapa 1). Função e substituição sem tabela precisam ser lançadas em "Ajustes da RBC" (lançar outro valor).</div></div>`:'') + (semMeio.length
    ? `<div class="aviso att"><span class="ic">!</span><div>Falta a ficha de ${semMeio.length} mês(es): <b>${faixas(semMeio)}</b>. Esses meses sairão zerados na RBC. Envie a ficha que cobre esse intervalo.</div></div>`
    : (tab.length||borda.length||semBorda.length)?'':`<div class="aviso ok"><span class="ic">✓</span><div>A ficha cobre todo o período, de ${mesTxt(S.res.meses[0])} a ${mesTxt(S.res.meses[S.res.meses.length-1])}.</div></div>`);
}
const OPC_CAT = ['SUBSIDIO','FC_PREV','VB','GAJ','ATS','VPI','VPNI','VPNI_JUD','FC','SUBST','AQ','AQ_TREIN','GAE','GAS','APJ','DIF2886','GEXTRA','REDUTOR','V1323_VB','V1323_GAJ','V1323_ATS','V1323_VPNI','V1323_FC','VPI_DED','FALTAS','V1198','PSS','GN','PASSIVO','IGNORAR','CLASSIFICAR'];
const catSelect = (k,sel) => `<select data-k="${esc(k)}" aria-label="Categoria">${OPC_CAT.map(c=>`<option value="${c}"${c===sel?' selected':''}>${esc(c==='CLASSIFICAR'?'— escolha —':nome(c))}</option>`).join('')}</select>`;
// Sugestão para rubrica não reconhecida: a rubrica mais parecida entre as ~400 já classificadas nas fichas das RBCs da DIPROF
// (similaridade de cosseno de trigramas de caracteres). No teste "deixa uma de fora", acerta 80% quando a similaridade é ≥ 0,7.
// É só sugestão: a escolha continua com o usuário.
const nrmRub = s => String(s||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/[^A-Z0-9%]+/g,' ').trim();
const tri = s => { s=' '+nrmRub(s)+' '; const f=new Map(); for(let i=0;i<s.length-2;i++){ const k=s.slice(i,i+3); f.set(k,(f.get(k)||0)+1); } let n=0; for(const v of f.values()) n+=v*v; n=Math.sqrt(n)||1; for(const [k,v] of f) f.set(k,v/n); return f; };
let RUBVEC=null;
function sugerirCategoria(desc){
  if(!RUBVEC) RUBVEC=(typeof RUBREF!=='undefined'?RUBREF:[]).map(([d,c])=>({d,c,v:tri(d)}));
  const v=tri(desc); let best=null;
  for(const r of RUBVEC){ let s=0; for(const [k,x] of v){ const y=r.v.get(k); if(y) s+=x*y; } if(!best||s>best.s) best={s,d:r.d,c:r.c}; }
  return best&&best.s>=0.6?best:null;
}
// rubricas: as não reconhecidas vão para "A resolver"; a lista completa, para "Ajustes da RBC"
function htmlRubricas(C){
  const linha=e=>{ const sg=e.cat==='CLASSIFICAR'?sugerirCategoria(e.desc):null; return `<tr><td class="l">${esc(e.cod)}</td><td class="l wrap">${esc(e.desc)}</td><td class="l">${mesTxt(e.primeiro)} a ${mesTxt(e.ultimo)}</td><td>${f2(e.total)}</td><td class="l">${catSelect(e.cod+'|'+e.desc,e.cat)}${S.cats[e.cod+'|'+e.desc]?' <span class="muted small">alterada</span>':''}${sg?`<div class="muted small" style="margin-top:4px">Sugestão: <b>${esc(nome(sg.c))}</b> — parecida com “${esc(sg.d)}” (${Math.round(sg.s*100)}%) <button class="btn link" data-sug="${esc(e.cod+'|'+e.desc)}" data-cat="${sg.c}">usar</button></div>`:''}</td></tr>`; };
  const cab='<thead><tr><th class="l">Código</th><th class="l">Descrição na ficha</th><th class="l">Aparece em</th><th>Soma</th><th class="l">É o quê?</th></tr></thead>';
  const res=C.naoRec.length?`<section class="res-item"><h4>${C.naoRec.length} rubrica(s) não reconhecida(s)</h4><p class="muted small" style="margin:0 0 10px">Ficam fora da RBC até você dizer o que são. Se não fizer parte da remuneração (desconto, auxílio, indenização), escolha "Não entra na RBC".</p><div class="tw"><table>${cab}<tbody>${C.naoRec.map(linha).join('')}</tbody></table></div></section>`:'';
  const outras=C.inv.filter(e=>e.cat!=='CLASSIFICAR');
  const aju=`<details class="res-item"><summary>Como cada rubrica foi classificada (${outras.length})</summary><p class="muted small">Corrija se alguma estiver errada. A mudança vale para a ficha inteira.</p><div class="tw"><table>${cab}<tbody>${outras.map(linha).join('')}</tbody></table></div></details>`;
  return [res,aju];
}
function ligarRubricas(el){
  el.querySelectorAll('select[data-k]').forEach(s=>s.onchange=()=>{ const k=s.dataset.k, i=k.indexOf('|'); if(s.value===RBC.classify(k.slice(0,i),k.slice(i+1))) delete S.cats[k]; else S.cats[k]=s.value; calc(); });
  el.querySelectorAll('button[data-sug]').forEach(b=>b.onclick=()=>{ S.cats[b.dataset.sug]=b.dataset.cat; calc(); });
}

// ------------------------------------------------------------ valores sem mês e ajustes
const REMUN_OPC = RBC.REMUN.filter(c=>c!=='FALTAS');
function formDist(key, o){
  const id=k=>`d_${k}_${key}`;
  return `<div class="form-dist" data-form="${key}">
    <div class="campos">
      <label class="c2">Lançar como<select id="${id('cat')}">${REMUN_OPC.map(c=>`<option value="${c}"${c===o.cat?' selected':''}>${esc(nome(c))}</option>`).join('')}</select></label>
      <label class="c2">Refere-se a partir de<input type="date" id="${id('ini')}"></label>
      <label class="c2">até<input type="date" id="${id('fim')}"></label>
    </div>
    <div class="modos" role="radiogroup" aria-label="Como distribuir">
      <label class="modo"><input type="radio" name="${id('modo')}" value="igual" checked><div><b>Dividir igualmente</b><span>O valor pago é repartido em partes iguais entre os meses.</span></div></label>
      <label class="modo"><input type="radio" name="${id('modo')}" value="unidade"><div><b>Valor fixo por mês</b><span>Ex.: VPI de R$ 59,87. Preenche do último mês para trás.</span></div></label>
      <label class="modo"><input type="radio" name="${id('modo')}" value="percentualVB"><div><b>Percentual do vencimento</b><span>Ex.: AQ de 7,5%, calculado sobre o vencimento de cada mês.</span></div></label>
    </div>
    <div class="campos">
      <label class="c2">Valor pago (R$)<input type="number" step="0.01" id="${id('valor')}" value="${o.valor!=null?o.valor:''}"></label>
      <label class="c2" id="${id('parBox')}" hidden><span id="${id('parLbl')}">Valor por mês (R$)</span><input type="number" step="0.01" id="${id('par')}"></label>
    </div>
    <div style="display:flex;gap:14px;align-items:center;margin-top:14px;flex-wrap:wrap"><button class="btn peq" data-ok="${key}">Lançar nos meses</button><button class="btn link" data-cancel="${key}">Cancelar</button><span class="small" id="${id('msg')}" role="alert" style="color:var(--att)"></span></div>
  </div>`;
}
function ligarForm(key, o){
  const id=k=>`d_${k}_${key}`;
  const radios=[...document.getElementsByName(id('modo'))];
  const upd=()=>{ const m=radios.find(r=>r.checked).value; $(id('parBox')).hidden = m==='igual'; $(id('parLbl')).textContent = m==='unidade'?'Valor por mês (R$)':'Percentual do vencimento (%)'; };
  radios.forEach(r=>r.onchange=upd); upd();
  document.querySelector(`[data-cancel="${key}"]`).onclick=()=>{ delete S.abertos[key]; renderTudo(); };
  document.querySelector(`[data-ok="${key}"]`).onclick=()=>{
    const modo=radios.find(r=>r.checked).value, valor=parseFloat($(id('valor')).value), par=parseFloat($(id('par')).value), ini=$(id('ini')).value, fim=$(id('fim')).value;
    const msg=t=>{ $(id('msg')).textContent=t; };
    if(!ini||!fim) return msg('Informe o período a que o valor se refere.');
    if(ini>fim) return msg('A data inicial precisa ser anterior à final.');
    if(modo!=='percentualVB' && !valor) return msg('Informe o valor pago.');
    if(modo==='unidade' && !par) return msg('Informe o valor por mês.');
    if(modo==='percentualVB' && !par) return msg('Informe o percentual.');
    const m={cat:$(id('cat')).value, modo, valor:valor||0, ini, fim, origem:o.origem||'manual'};
    if(o.id) m.id=o.id; if(modo==='unidade') m.unidade=par; if(modo==='percentualVB') m.pct=par/100;
    S.manual.push(m); delete S.abertos[key]; calc();
  };
}
function htmlPend(C){
  const R=S.res; let h='', r=''; const ate=S.esp?(getRegras().tabelaAte||''):''; const vale=k=>!ate||k>ate;
  const abrir=(key,txt)=>S.abertos[key]?'':`<button class="btn sec peq" data-abrir="${key}">${txt||'Distribuir'}</button>`;
  const desc=(key)=>S.abertos[key]?'':`<button class="btn link" data-ack="${key}">Desconsiderar</button>`;
  if(C.pend.length){
    r+=`<section class="res-item"><h4>${C.pend.length} valor(es) pago(s) sem mês de referência</h4><p class="muted small" style="margin:0">Pagamentos que a calculadora não conseguiu ligar a um mês. Informe a que período se referem ou desconsidere. Enquanto não forem distribuídos, não entram na RBC.</p>`;
    R.pend.forEach((p,i)=>{ if(S.ack[p.id]||!vale(p.comp)||pendAutoMotivo(p)) return; const key='p'+i; r+=`<div class="item"><div class="item-top"><span class="t">${esc(nome(p.cat))}</span><span class="muted small">pago em ${mesTxt(p.comp)}</span><span class="v">${rs(p.valor)}</span>${abrir(key)}${S.abertos[key]?'':`<button class="btn link" data-proprio="${i}">Incluir em ${mesTxt(p.comp)}</button>`}${desc(key)}</div><p class="d">${p.motivo==='Sobra após alocar retroativo'?'Parte de um atrasado que sobrou depois da distribuição automática.':'Pago sem indicação do mês a que se refere.'}</p>${S.abertos[key]?formDist(key,{cat:p.cat,valor:p.valor}):''}</div>`; });
    r+=`</section>`;
  }
  const est=R.log.filter(l=>l.tipo==='estorno');
  if(C.pendAuto.length||est.length){
    h+=`<details class="res-item"><summary>Resolvidos pela calculadora (${C.pendAuto.length+est.length})</summary><p class="muted small">Valores sem mês de referência que não entram na RBC por um motivo identificado. Para incluir algum, use "Lançar outro valor".</p>`+
      C.pendAuto.map(p=>`<div class="item"><div class="item-top"><span class="t">${esc(nome(p.cat))}</span><span class="muted small">pago em ${mesTxt(p.comp)}</span><span class="v">${rs(p.valor)}</span></div><p class="d">${esc(p.auto)}.</p></div>`).join('')+
      est.map(l=>`<div class="item"><div class="item-top"><span class="t">${esc(nome(l.cat))}</span><span class="muted small">pago em ${mesTxt(l.comp)}, estornado em ${mesTxt(l.compEstorno)}</span><span class="v">${rs(l.valor)}</span></div><p class="d">Pagamento e estorno do mesmo valor: anulam-se.</p></div>`).join('')+`</details>`;
  }
  h+=`<section class="res-item"><h4>Datas a confirmar (${C.parc.length})</h4>`;
  if(C.parc.length){
    h+=`<p class="muted small" style="margin:0 0 12px">Nestes meses o atrasado cobriu só parte do mês. A data de início foi deduzida do valor pago e pode variar um dia. Confirme no ato (progressão, título, portaria).</p><div class="tw"><table><thead><tr><th class="l">Mês</th><th class="l">Parcela</th><th class="l">Início deduzido</th><th>Valor no mês</th><th class="l">Pago em</th></tr></thead><tbody>`+
      C.parc.map(a=>`<tr><td class="l">${mesTxt(a.comp)}</td><td class="l">${esc(nome(a.cat))}</td><td class="l">${a.diaInicio?'dia '+a.diaInicio+' ('+a.dias+' dias)':''}</td><td>${f2(a.valor)}</td><td class="l">${mesTxt(a.pagoEm)}</td></tr>`).join('')+`</tbody></table></div>`;
  } else h+=`<p class="muted small" style="margin:0">Nenhuma.</p>`;
  h+=`</section>`;
  // atrasados que a calculadora distribuiu sozinha: o usuário pode desconsiderar
  const auto=R.log.filter(l=>l.tipo==='retroativo');
  if(auto.length){
    h+=`<details class="res-item"><summary>Atrasados distribuídos automaticamente (${auto.length})</summary><p class="muted small">Pagamentos posteriores que a calculadora ligou aos meses de origem comparando com a tabela ou com o valor do mês seguinte. Desconsidere os que não devem entrar na RBC.</p><div class="tw"><table><thead><tr><th class="l">Parcela</th><th class="l">Pago em</th><th>Valor</th><th class="l">Distribuído em</th><th></th></tr></thead><tbody>`+
      auto.map(l=>`<tr><td class="l">${esc(nome(l.cat))}</td><td class="l">${mesTxt(l.pagoEm)}</td><td>${f2(l.valor)}</td><td class="l">${faixas(l.aloc.map(a=>a.comp))}</td><td><button class="btn link" data-ign="${l.pagoEm}|${l.cat}" data-v="${l.valor}">Desconsiderar</button></td></tr>`).join('')+`</tbody></table></div></details>`;
  }
  if(S.manual.length){
    const logs=R.log.filter(l=>l.tipo==='manual');
    h+=`<section class="res-item"><h4>Distribuições feitas por você</h4>`+S.manual.map((m,i)=>{
      const lg=logs.find(l=>l.cat===m.cat && Math.abs((l.valor||0)-(m.valor||0))<0.005); const tot=lg?lg.aloc.reduce((s,a)=>s+a.valor,0):null;
      const como=m.modo==='igual'?'em partes iguais':m.modo==='unidade'?'em '+rs(m.unidade)+' por mês':(m.pct*100).toLocaleString('pt-BR')+'% do vencimento';
      const dif=tot!=null&&m.valor?m.valor-tot:0;
      return `<div class="item feito"><div class="item-top"><span class="t">${esc(nome(m.cat))}</span><span class="muted small">${dataBr(m.ini)} a ${dataBr(m.fim)}, ${como}</span><span class="v">${tot==null?'':rs(tot)}</span><button class="btn link" data-rm="${i}">Desfazer</button></div>${Math.abs(dif)>0.05?`<p class="d">Pago: ${rs(m.valor)}. Diferença de ${rs(dif)} entre o pago e o calculado.</p>`:''}</div>`; }).join('')+`</section>`;
  }
  const descs=[...Object.entries(S.ack).map(([id,a])=>({tipo:'ack',id,...a})),...Object.entries(S.ignorar).map(([id,a])=>({tipo:'ign',id,...a}))];
  if(descs.length){
    h+=`<section class="res-item"><h4>Desconsiderados por você (${descs.length})</h4><p class="muted small" style="margin:0 0 6px">Ficam fora da RBC e são listados na planilha.</p>`+
      descs.map(d=>`<div class="item"><div class="item-top"><span class="t">${esc(d.desc||nome(d.cat))}</span><span class="muted small">pago em ${mesTxt(d.comp)}</span><span class="v">${rs(d.valor)}</span><button class="btn link" data-undo="${d.tipo}|${esc(d.id)}">Desfazer</button></div></div>`).join('')+`</section>`;
  }
  const pas=R.passivos.map((p,i)=>({p,i})).filter(x=>!S.ack[x.p.id]);
  h+=`<details class="res-item"${Object.keys(S.abertos).some(k=>k[0]==='q')?' open':''}><summary>Passivos e exercícios anteriores (${pas.length})</summary><p class="muted small">Pagamentos judiciais e de exercícios anteriores. Em geral não entram na RBC porque não tiveram contribuição. Distribua só se a DIPROF decidir incluir; desconsidere para registrar a exclusão.</p>`+
    pas.map(({p,i})=>{ const key='q'+i, au=(S.passivoAuto||{})[p.id]; return `<div class="item${au?' feito':''}"><div class="item-top"><span class="t">${esc(p.desc)}</span><span class="muted small">pago em ${mesTxt(p.comp)}</span><span class="v">${rs(p.valor)}</span>${au?'':abrir(key)}${desc(key)}</div>${au?`<p class="d">Teve contribuição: distribuído em ${faixas(au.meses)} pela diferença para o nível pago desde ${mesTxt(au.nivel)} (regra "Exercício anterior com contribuição"). Desconsidere para tirar da RBC.</p>`:''}${S.abertos[key]?formDist(key,{cat:'VB',valor:p.valor}):''}</div>`; }).join('')+`</details>`;
  const dvFalta=S.devol.filter(p=>p.aplicar!==false&&!(p.ini&&p.fim)).length;
  const dv=`<section class="res-item"><h4>${dvFalta?dvFalta+' devolução(ões) de contribuição sem período':'Contribuição devolvida'}</h4><p class="muted small" style="margin:0 0 10px">Períodos em que a contribuição foi restituída. Continuam na RBC e na média, mas ficam fora da base do benefício especial (coluna própria na planilha). A calculadora preenche o que a ficha informa.</p>`+
    (S.devol.length?`<div class="tw" style="max-height:none"><table class="ed"><thead><tr><th class="l">Fora do benefício especial</th><th class="l">De</th><th class="l">Até</th><th class="l">Origem</th><th></th></tr></thead><tbody>${S.devol.map((p,i)=>`<tr><td><input type="checkbox" data-dvap="${i}"${p.aplicar!==false?' checked':''} aria-label="Excluir do benefício especial"></td><td><input type="date" data-dv="${i}" data-c="ini" value="${esc(p.ini)}" aria-label="Início"></td><td><input type="date" data-dv="${i}" data-c="fim" value="${esc(p.fim)}" aria-label="Fim"></td><td class="l wrap small">${p.semPeriodo&&!(p.ini&&p.fim)&&p.aplicar!==false?'<span class="tag att">informe o período</span> ':''}${p.origem==='ficha'&&p.aplicar===false?'<span class="tag info">pode ser devolução parcial: marque se foi integral</span> ':''}${esc(p.obs||'informado por você')}</td><td><button class="btn link" data-dvrm="${i}">Remover</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="muted small" style="margin:0 0 8px">Nenhuma devolução encontrada na ficha.</p>')+
    `<button class="btn sec peq" id="dvAdd" style="margin-top:10px">Adicionar período</button></section>`;
  if(dvFalta) r+=dv; else h+=dv;
  h+=`<section class="res-item"><h4>Lançar outro valor</h4><p class="muted small" style="margin:0 0 10px">Para um valor que não aparece na ficha, como a VPNI judicial informada pela DIPROF.</p>${S.abertos.livre?formDist('livre',{cat:'VB'}):abrir('livre','Lançar valor')}</section>`;
  return [r,h];
}
function ligarPend(el){
  const R=S.res;
  el.querySelectorAll('[data-abrir]').forEach(b=>b.onclick=()=>{ const k=b.dataset.abrir; S.abertos={[k]:true}; renderTudo(); const f=document.querySelector(`[data-form="${k}"]`); if(f){ for(let d=f.closest('details');d;d=d.parentElement&&d.parentElement.closest('details')) d.open=true; f.scrollIntoView({block:'center'}); f.querySelector('input[type=date]').focus(); } });
  el.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{ S.manual.splice(+b.dataset.rm,1); calc(); });
  // atalho: o valor sem mês refere-se ao próprio mês do pagamento
  el.querySelectorAll('[data-proprio]').forEach(b=>b.onclick=()=>{ const p=R.pend[+b.dataset.proprio]; if(!p) return; const k=p.comp;
    S.manual.push({cat:p.cat,modo:'igual',valor:p.valor,ini:k+'-01',fim:ultimoDia(k),origem:p.comp,id:p.id}); calc(); });
  el.querySelectorAll('input[data-dv]').forEach(x=>x.onchange=()=>{ const p=S.devol[+x.dataset.dv]; if(p){ p[x.dataset.c]=x.value; renderTudo(); } });
  el.querySelectorAll('input[data-dvap]').forEach(x=>x.onchange=()=>{ const p=S.devol[+x.dataset.dvap]; if(p){ p.aplicar=x.checked; renderTudo(); } });
  el.querySelectorAll('[data-dvrm]').forEach(b=>b.onclick=()=>{ S.devol.splice(+b.dataset.dvrm,1); renderTudo(); });
  if($('dvAdd')) $('dvAdd').onclick=()=>{ S.devol.push({ini:'',fim:'',obs:'',origem:'manual',aplicar:true}); renderTudo(); const l=document.querySelectorAll('input[data-dv][data-c="ini"]'); if(l.length) l[l.length-1].focus(); };
  el.querySelectorAll('[data-ack]').forEach(b=>b.onclick=()=>{ const k=b.dataset.ack, i=+k.slice(1);
    const p=k[0]==='p'?R.pend[i]:R.passivos[i]; if(!p) return;
    S.ack[p.id]={cat:p.cat||'PASSIVO',desc:p.desc||'',comp:p.comp,valor:p.valor}; renderTudo(); });
  el.querySelectorAll('[data-ign]').forEach(b=>b.onclick=()=>{ const [comp,cat]=b.dataset.ign.split('|'); S.ignorar[comp+'|'+cat]={cat,comp,valor:+b.dataset.v}; calc(); });
  el.querySelectorAll('[data-undo]').forEach(b=>b.onclick=()=>{ const [t,...r]=b.dataset.undo.split('|'); const id=r.join('|'); if(t==='ack') delete S.ack[id]; else delete S.ignorar[id]; calc(); });
  for(const key of Object.keys(S.abertos)){
    let o={cat:'VB'};
    if(key[0]==='p'){ const p=R.pend[+key.slice(1)]; if(p) o={cat:p.cat,valor:p.valor,id:p.id,origem:p.comp}; }
    else if(key[0]==='q'){ const p=R.passivos[+key.slice(1)]; if(p) o={cat:'VB',valor:p.valor,id:p.id,origem:p.comp}; }
    if(document.querySelector(`[data-form="${key}"]`)) ligarForm(key,o);
  }
}

// ------------------------------------------------------------ etapa 2: conferência e emissão
const SIT_TXT={ok:'confere',comp:'diferença no mês, compensada no ano',att:'diferença a verificar',nv:'não verificado',none:'sem ficha'};
const SIT_CMP={'moeda diferente':['none','Ficha em outra escala de moeda'],'pago a menor':['att','Pago abaixo do esperado'],'pago a maior':['comp','Pago acima do esperado'],'não pago':['att','Esperado e não pago'],'pago sem previsão':['comp','Pago sem previsão nos relatórios'],'sem ficha':['none','Sem ficha']};
const GRUPO_NOME={TOTAL:'Remuneração total',VPNI:'VPNI (inclui judicial)',GAJ:'GAJ / abono',VPI:'VPI'};
function renderComparacao(C){
  const el=$('comparacao');
  if(!S.esp){ el.innerHTML=`<div class="bloco"><h3>Remuneração esperada × paga</h3><div class="aviso info" style="margin:0"><span class="ic">i</span><div>Para comparar o que foi pago com o que era devido, informe o cargo e a progressão na etapa 1. <button class="btn link" id="irE1">Ir para a etapa 1</button></div></div></div>`; $('irE1').onclick=()=>irPara(1); return; }
  const cmp=S.cmp||[]; const gr={};
  for(const m of cmp) for(const i of m.itens){ if(i.sit==='sem ficha') continue; const k=i.cat+'|'+i.sit; const g=gr[k]||(gr[k]={cat:i.cat,sit:i.sit,meses:[],soma:0}); g.meses.push(m.comp); g.soma+=i.dif; }
  const fo={}; for(const m of cmp) for(const i of m.fora||[]){ const g=fo[i.cat]||(fo[i.cat]={cat:i.cat,meses:[],soma:0}); g.meses.push(m.comp); g.soma+=i.dif; }
  const foraTxt=Object.values(fo).map(g=>`${esc(nome(g.cat).toLowerCase())}: ${faixas(g.meses)} (pago − esperado ${rs(RBC.r2(g.soma))})`).join('; ');
  const lista=Object.values(gr).sort((a,b)=>b.meses.length-a.meses.length);
  const comFicha=cmp.filter(m=>m.itens.every(i=>i.sit!=='sem ficha'));
  const iguais=comFicha.filter(m=>!m.itens.length).length;
  const av=S.esp.avisos;
  el.innerHTML=`<div class="bloco"><h3>Remuneração esperada × paga</h3>
    <p class="muted small" style="margin:0 0 12px">A esperada vem dos relatórios do RH e das tabelas de remuneração; a paga, da ficha (antes das regras de incidência). A RBC usa os valores pagos; as diferenças abaixo mostram onde conferir: erro de pagamento, relatório incompleto ou parcela fora da base.</p>
    <div class="numeros"><div><span>Meses comparados</span><b>${comFicha.length}</b></div><div><span>Pagos como esperado</span><b style="color:var(--ok)">${iguais}</b></div><div><span>Com diferença</span><b style="color:${comFicha.length-iguais?'var(--att)':'var(--ok)'}">${comFicha.length-iguais}</b></div></div>
    ${lista.length?`<div class="tw"><table><thead><tr><th class="l">Parcela</th><th class="l">O que aconteceu</th><th class="l">Períodos</th><th>Meses</th><th>Pago − esperado</th></tr></thead><tbody>${lista.map(g=>`<tr class="clic" data-mes="${g.meses[0]}" tabindex="0"><td class="l">${esc(GRUPO_NOME[g.cat]||nome(g.cat))}</td><td class="l"><span class="sit ${SIT_CMP[g.sit][0]}">${SIT_CMP[g.sit][1]}</span></td><td class="l wrap">${faixas(g.meses)}</td><td>${g.meses.length}</td><td>${f2(RBC.r2(g.soma))}</td></tr>`).join('')}</tbody></table></div><p class="muted small" style="margin:8px 0 0">Clique em uma linha para ver o primeiro mês no detalhe abaixo.</p>`:'<div class="aviso ok"><span class="ic">✓</span><div>Todos os meses foram pagos como esperado.</div></div>'}
    ${foraTxt?`<div class="aviso info"><span class="ic">i</span><div>Fora da base do PSS, não conta como diferença: ${foraTxt}. Função e substituição só integram a RBC até ${mesTxt(S.res.regras.fcAte)}, salvo opção do servidor pela contribuição.</div></div>`:''}
    ${av.length?`<div class="aviso att"><span class="ic">!</span><div>Avisos da remuneração esperada: ${av.map(a=>esc(a.texto)+' ('+faixas(a.meses)+')').join('; ')}.</div></div>`:''}
  </div>`;
  el.querySelectorAll('tr[data-mes]').forEach(tr=>{ const go=()=>{ S.sel=tr.dataset.mes; renderConferencia(C); $('detalhe').scrollIntoView({block:'start'}); }; tr.onclick=go; tr.onkeydown=e=>{ if(e.key==='Enter') go(); }; });
}
// o que exige decisão antes de emitir; o resto fica em "Ajustes da RBC"
function resolverItens(C){
  const it=[]; const nInc=S.rel.PROGRESSAO.filter(r=>r.origem==='incerta'&&!r.revogada).length;
  if(!$('cargo').value) it.push('cargo'); if(nInc) it.push('progressao');
  for(const x of C.naoRec) it.push('rubrica'); for(const x of C.pend) it.push('valor');
  // devolução sem período só pede decisão quando marcada como integral (a da ficha sem período entra desmarcada: pode ser parcial)
  for(const p of S.devol) if(p.aplicar!==false&&!(p.ini&&p.fim)) it.push('devolucao');
  return it;
}
function renderEtapa2Extras(C){
  const sv=[$('nome').value||'Sem nome', $('cargo').value?$('cargo').value.toLowerCase():'<b>cargo não informado</b>', {OFICIAL:'oficial de justiça',SEGURANCA:'segurança'}[$('especialidade').value], brData(iniEf())+' a '+brData(fimEf()), $('processo').value&&'SEI '+$('processo').value].filter(Boolean);
  $('servResumo').innerHTML=sv.map(x=>x.startsWith('<b>')?x:esc(x)).join(' · ')+` <button class="btn link" id="editServ">alterar</button>`;
  $('editServ').onclick=()=>irPara(1);
  if(S.notasEntrada) $('servResumo').insertAdjacentHTML('beforeend',`<div class="aviso info" style="margin:10px 0 0"><span class="ic">i</span><div>Deduzido dos arquivos: ${S.notasEntrada}</div></div>`);
  const nInc=S.rel.PROGRESSAO.filter(r=>r.origem==='incerta'&&!r.revogada).length;
  const [rr,ra]=htmlRubricas(C), [pr,pa]=htmlPend(C);
  let ex='';
  if(!$('cargo').value) ex+=`<section class="res-item"><h4>Cargo não informado</h4><p class="muted small" style="margin:0">Sem o cargo não há remuneração esperada nem conferência de classe e padrão. <button class="btn link" data-ir1="1">Informar na etapa 1</button></p></section>`;
  if(nInc) ex+=`<section class="res-item"><h4>${nInc} linha(s) da progressão com classe/padrão a conferir</h4><p class="muted small" style="margin:0">Lidas por imagem e não confirmadas pelo vencimento pago${S.anteriores.some(a=>a.r&&a.r.refs&&Object.keys(a.r.refs).length)?" nem pela coluna CLASSE/PADRÃO da planilha da DIPROF":""}. <button class="btn link" data-ir1="1">Conferir na etapa 1</button></p></section>`;
  const res=ex+rr+pr, n=resolverItens(C).length;
  $('resolverBox').hidden=!res; $('resolver').innerHTML=res; $('resolverTit').textContent=`A resolver antes de emitir (${n})`;
  $('ajustes').innerHTML=pa+ra;
  const a=S.manual.length+Object.keys(S.ack).length+Object.keys(S.ignorar).length;
  $('ajustesResumo').textContent=`(${C.parc.length} data(s) deduzida(s)${a?', '+a+' ajuste(s) seu(s)':''})`;
  const e2=$('e2'); ligarRubricas(e2); ligarPend(e2);
  e2.querySelectorAll('[data-ir1]').forEach(b=>b.onclick=()=>{ irPara(1); if(nInc){ $('tabelasBox').open=true; $('tabelasBox').scrollIntoView({block:'start'}); } });
}
function renderConferencia(C){
  renderEtapa2Extras(C);
  const R=S.res; if(!R) return;
  const pend=[]; const nRes=resolverItens(C).length; if(nRes) pend.push(`${nRes} item(ns) no quadro "A resolver"`); if(C.none) pend.push(`${C.none} mês(es) sem ficha`);
  if(!S.recs.length){   // sem ficha: nada a conferir contra o pago; o que importa é a entrada (progressão, AQ, 13,23%)
    const pres=S.rel.PROGRESSAO.some(r=>r.origem==='presumida'&&!r.revogada), semAQ=!S.rel.AQ.length, sem1323=!S.rel.V1323.length&&R.meses.some(k=>k>='2015-01'&&k<='2016-03');
    const conf=[pres&&'a progressão é <b>presumida</b> (A1 no exercício e um padrão por ano): confirme no assentamento funcional', semAQ&&'nenhum adicional de qualificação informado: se havia, lance na tabela de AQ da etapa 1', sem1323&&'o período inclui 01/2015 a 03/2016: se o 13,23% foi pago, informe na tabela de 13,23%', getRegras().tetoDesde&&`os valores estão limitados ao teto do RGPS desde ${mesTxt(getRegras().tetoDesde.slice(0,7))} (${esc((S.tetoAuto&&S.tetoAuto.motivo)||'regra de teto')}); desligue em Regras se não for o caso`].filter(Boolean);
    $('veredito').innerHTML=`<div class="veredito ${nRes?'att':'ok'}"><div class="selo" aria-hidden="true">${nRes?'!':'i'}</div><div>
      <h3>${nRes?'Há pendências antes de gerar':'RBC calculada pela tabela (sem ficha financeira)'}</h3>
      <p>Sem ficha, a contribuição descontada e o pagamento não podem ser conferidos: a RBC depende só dos dados da etapa 1.${nRes?` ${nRes} item(ns) no quadro "A resolver". <button class="btn link" id="irPend">Ver</button>`:''}</p>
      ${conf.length?`<p>Antes de emitir, confira: ${conf.join('; ')}. <button class="btn link" id="irE1v">Ir para a etapa 1</button></p>`:''}
    </div></div>`;
    if($('irPend')) $('irPend').onclick=()=>$('resolverBox').scrollIntoView({block:'start'});
    if($('irE1v')) $('irE1v').onclick=()=>{ irPara(1); $('tabelasBox').open=true; $('tabelasBox').scrollIntoView({block:'start'}); };
    $('comparacao').innerHTML='';
  } else {
  const ok=!C.att && !pend.length;
  const titulo = ok ? 'A RBC está consistente com a ficha' : C.att ? `A contribuição não confere em ${C.att} ano(s)` : 'Há pendências antes de gerar';
  const lista = C.anosAtt.map(a=>`<li><b>${a.ano}</b>: diferença de ${rs(a.dif)} ${a.dif>0?'(descontado a mais do que a RBC explica)':'(descontado a menos do que a RBC exige)'}${a.causas.length?'. Provável causa: '+esc(a.causas.join('; ')):'. Sem causa identificada: confira a composição dos meses em laranja'}.</li>`).join('');
  $('veredito').innerHTML=`<div class="veredito ${ok?'ok':'att'}"><div class="selo" aria-hidden="true">${ok?'✓':'!'}</div><div>
    <h3>${titulo}</h3>
    <p>${C.anosVerif?`A contribuição descontada confere com a RBC em ${C.anosOk} de ${C.anosVerif} anos verificáveis (tolerância de 1% da contribuição do ano).`:'Nenhum ano verificável no período.'}${C.nv?` Antes de ${mesTxt(R.regras.conferirDesde)} não há verificação.`:''}${S.cmp?` O pagamento difere do esperado em ${C.divMes.size} mês(es); veja abaixo.`:''}</p>
    ${pend.length?`<p>Pendente: ${pend.join('; ')}.${nRes?' <button class="btn link" id="irPend">Ver</button>':''}</p>`:''}
  </div></div>
  ${lista?`<details class="bloco"${C.anosAtt.length<=6?' open':''}><summary>Anos com diferença na contribuição (${C.anosAtt.length})</summary><ul style="margin:10px 0 0;padding-left:20px;display:grid;gap:6px">${lista}</ul></details>`:''}
  <div class="numeros"><div><span>Contribuição descontada na ficha</span><b>${rs(R.resumo.pssFicha)}</b></div><div><span>Contribuição esperada pela RBC</span><b>${rs(R.resumo.pssCalc)}</b></div><div><span>Diferença no período</span><b style="color:${Math.abs(R.resumo.dif)>1?'var(--att)':'var(--ok)'}">${rs(R.resumo.dif)}</b></div></div>`;
  if($('irPend')) $('irPend').onclick=()=>$('resolverBox').scrollIntoView({block:'start'});
  renderComparacao(C);
  }
  renderMapa(C);
  renderDetalhe(C); renderTabela(C);
  const alt=regrasAlteradas(); $('regrasResumo').textContent = alt.length?`(${alt.length} alterada(s) em relação ao padrão)`:'(padrão DIPROF)';
}
// ------------------------------------------------------------ mapa mês a mês
// Cada mês mostra o valor da RBC; a cor responde a uma pergunta por vez (modo): a RBC bate com a anterior? a contribuição
// confere? o pago bate com o esperado? Canto azul = mês em que a calculadora ajustou o valor da ficha.
const MODOS_MAPA=[['rbc','RBC anterior'],['contrib','Contribuição'],['esp','Pago × esperado']];
function modosDisponiveis(){ return {rbc:S.anteriores.length>0&&!!CC, contrib:true, esp:!!S.esp&&S.recs.length>0}; }
function modoMapa(){ const d=modosDisponiveis(); if(S.modoMapa&&d[S.modoMapa]) return S.modoMapa; return d.rbc?'rbc':'contrib'; }
function dadosAnterior(){
  if(!S.anteriores.length||!CC||!S.res) return null;
  const i=Math.min(S.cmpSel||0,S.anteriores.length-1), a=S.anteriores[i], c=CC.comparar(S.res.linhas,S.res.gns,a.r);
  const cs=causasCmp(c.dif.slice(0,400)), dif={}, gn={}; for(const d of c.dif) dif[d.k]=d; for(const g of c.gnDif) gn[g.ano]=g;
  return {nome:a.nome, mensal:a.r.mensal||{}, gnAnt:a.r.gn||{}, dif, gn, cs};
}
const valMapa=v=>{ if(v==null||isNaN(v)) return ''; const a=Math.abs(v); return a>=1e6?(v/1e6).toLocaleString('pt-BR',{maximumFractionDigits:2})+' mi':Math.round(v).toLocaleString('pt-BR'); };
function ajustadoMes(l){ return !!((l.ajustes&&l.ajustes.length)||l.daTabela||l.semFicha||l.borda); }
function renderMapa(C){
  const R=S.res, modo=modoMapa(), disp=modosDisponiveis(), ant=modo==='rbc'?dadosAnterior():null;
  // seletor
  $('mapaModos').innerHTML='<span class="rot">O que conferir:</span>'+MODOS_MAPA.filter(([m])=>disp[m]).map(([m,t])=>`<button type="button" data-m="${m}" aria-pressed="${m===modo}">${t}</button>`).join('');
  $('mapaModos').querySelectorAll('button').forEach(b=>b.onclick=()=>{ S.modoMapa=b.dataset.m; renderMapa(C); });
  $('mapaTxt').textContent={
    rbc:`Cada quadrado mostra a remuneração de contribuição do mês. Verde: igual à RBC anterior${ant?` (${ant.nome})`:''}; bege: diferente, com causa provável; laranja: diferente, sem causa identificada. Passe o mouse para ver a causa; clique para a composição.`,
    contrib:'Cada quadrado mostra a remuneração de contribuição do mês. A cor diz se a contribuição descontada confere com a calculada sobre a RBC. A conferência vale para o ano: atrasados são descontados no mês em que são pagos.',
    esp:'Cada quadrado mostra a remuneração de contribuição do mês. A cor diz se o que foi pago (ficha) bate com o esperado pelas tabelas e relatórios. Diferença aqui não muda a RBC: mostra onde conferir.'}[modo];
  const gnPor={}; for(const g of R.gns) gnPor[g.ano]=g;
  const lin={}; for(const l of R.linhas) lin[l.comp]=l;
  const anos=[...new Set(R.meses.map(k=>k.slice(0,4)))];
  const parcMes=new Set(C.parc.map(p=>p.comp));
  const sitMes=k=>{ const l=lin[k];
    if(modo==='contrib') return C.sit[k];
    if(modo==='esp') return !l.fonte?'none':!S.espBy[k]?'nv':C.divMes.has(k)?'att':'ok';
    if(ant.mensal[k]==null) return 'nv'; const d=ant.dif[k]; return !d?'ok':ant.cs[k]?'comp':'att'; };
  let m='<span></span>'+MESES.map(x=>`<span class="cab">${x}</span>`).join('')+'<span class="cab">13º</span><span class="cab">ano</span>';
  for(const y of anos){
    m+=`<span class="ano">${y}</span>`;
    let soma=0, nIg=0, nTot=0, nDiv=0, nEsp=0;
    for(let i=1;i<=12;i++){ const k=y+'-'+String(i).padStart(2,'0'), l=lin[k];
      if(!l){ m+='<span class="cel vazio"></span>'; continue; }
      const s=sitMes(k); soma+=l.total||0;
      if(modo==='rbc'&&s!=='nv'){ nTot++; if(s==='ok') nIg++; }
      if(modo==='esp'&&(s==='ok'||s==='att')){ nEsp++; if(s==='att') nDiv++; }
      const cls=['cel',s,parcMes.has(k)?'parc':'',ajustadoMes(l)?'aj':'',S.sel===k?'sel':''].filter(Boolean).join(' ');
      m+=`<button type="button" class="${cls}" data-k="${k}" aria-label="${esc(rotuloMes(k,s,modo,ant))}"><span class="v">${valMapa(l.total)}</span></button>`; }
    const g=gnPor[y];
    if(g){ let sg=''; if(modo==='rbc'&&ant){ sg=ant.gn[y]?'att':(ant.gnAnt[y]!=null?'ok':''); } soma+=g.valor||0;
      m+=`<button type="button" class="cel gn${sg?' '+sg:''}${S.sel==='GN'+y?' sel':''}" data-k="GN${y}" aria-label="13º de ${y}: ${rs(g.valor)}"><span class="v">${valMapa(g.valor)}</span></button>`; }
    else m+='<span class="cel vazio"></span>';
    // resumo do ano
    const ay=C.anos[y]; let st='', txt='';
    if(modo==='contrib'){ if(!ay||!ay.verif){ txt='não verificado'; } else if(ay.ok){ st='ok'; txt='<b>confere</b>'; } else { st='att'; txt=`<b>${rs(ay.dif)}</b>`; } }
    else if(modo==='esp'){ if(!nEsp) txt='sem comparação'; else if(!nDiv){ st='ok'; txt='<b>pago = esperado</b>'; } else { st='att'; txt=`<b>${nDiv} mês(es) ≠</b>`; } }
    else { if(!nTot) txt='fora da anterior'; else if(nIg===nTot&&!(ant.gn[y])){ st='ok'; txt=`<b>${nIg}/${nTot} iguais</b>`; } else { st='att'; txt=`<b>${nIg}/${nTot} iguais${ant.gn[y]?' · 13º ≠':''}</b>`; } }
    m+=`<span class="anoSt ${st}" title="Total do ano na RBC (meses + 13º): ${rs(soma)}">${txt}<span class="t">Σ ${valMapa(soma)}</span></span>`;
  }
  $('mapa').innerHTML=m;
  // legenda do modo
  const leg={rbc:[['ok','Igual à RBC anterior'],['comp','Diferente, com causa provável'],['att','Diferente, sem causa identificada'],['nv','Fora da RBC anterior']],
    contrib:[['ok','Confere'],['comp','Diferença no mês, ano confere'],['att','Diferença em ano que não confere'],['nv','Não verificado'],['none','Sem ficha']],
    esp:[['ok','Pago como esperado'],['att','Pago diferente do esperado'],['nv','Sem esperada'],['none','Sem ficha']]}[modo];
  const corLeg={ok:'background:var(--ok-soft);border:1px solid var(--ok)',comp:'background:color-mix(in srgb,var(--comp) 22%,var(--paper));border:1px dashed var(--comp)',att:'background:color-mix(in srgb,var(--att) 34%,var(--paper));border:1px solid var(--att);box-shadow:inset 0 -3px 0 var(--att)',nv:'background:repeating-linear-gradient(135deg,var(--none) 0 3px,transparent 3px 6px)',none:'background:var(--none)'};
  $('mapaLeg').innerHTML=leg.map(([c,t])=>`<span><i style="${corLeg[c]}"></i>${t}</span>`).join('')+
    `<span><i class="aj"></i>Valor ajustado pela calculadora (não é o bruto da ficha)</span>`+(parcMes.size?`<span><i style="box-shadow:inset 0 0 0 3px var(--yellow)"></i>Data a confirmar</span>`:'')+
    `<span><i style="border-radius:7px;background:var(--navy-soft);border:1px solid var(--navy)"></i>13º</span>`;
  // interação
  const tip=$('mapaTip');
  $('mapa').querySelectorAll('button.cel').forEach(b=>{
    b.onclick=()=>{ S.sel=b.dataset.k; renderConferencia(C); const d=$('detalhe'); if(d.getBoundingClientRect().top>window.innerHeight-120) d.scrollIntoView({block:'nearest'}); };
    const mostra=()=>{ tip.innerHTML=dicaMes(b.dataset.k,modo,ant); tip.hidden=false; const r=b.getBoundingClientRect(), w=tip.offsetWidth, h=tip.offsetHeight;
      let x=Math.min(window.innerWidth-w-8,Math.max(8,r.left+r.width/2-w/2)), y=r.top-h-8; if(y<8) y=r.bottom+8; tip.style.left=x+'px'; tip.style.top=y+'px'; };
    b.onmouseenter=mostra; b.onfocus=mostra; b.onmouseleave=b.onblur=()=>{ tip.hidden=true; };
  });
}
window.addEventListener('scroll',()=>{ const t=$('mapaTip'); if(t) t.hidden=true; },{passive:true});
function rotuloMes(k,s,modo,ant){ const l=S.res.linhas.find(x=>x.comp===k); const t={ok:'confere',comp:'diferença compensada ou com causa',att:'diferença',nv:'não verificado',none:'sem ficha'}[s]||'';
  return `${mesTxt(k)}: RBC ${rs(l.total)}; ${MODOS_MAPA.find(x=>x[0]===modo)[1]}: ${t}`; }
function dicaMes(k,modo,ant){
  const R=S.res;
  if(k.startsWith('GN')){ const y=k.slice(2), g=R.gns.find(x=>x.ano===y); if(!g) return '';
    const ga=ant&&ant.gnAnt[y]; return `<h4>13º de ${y}</h4><div class="ln"><span>Na RBC</span><span>${rs(g.valor)}</span></div><div class="ln"><span>Base (${mesTxt(g.baseComp)}) × ${g.avos}/12</span><span>${rs(g.base)}</span></div>`+
      (ga!=null?`<div class="ln"><span>RBC anterior</span><span>${rs(ga)}</span></div>`:'')+'<div class="cz">Clique para ver o cálculo.</div>'; }
  const l=R.linhas.find(x=>x.comp===k), e=S.espBy[k]; if(!l) return '';
  let h=`<h4>${mesTxt(k)}</h4><div class="ln"><span>Na RBC</span><span>${rs(l.total)}</span></div>`;
  if(e) h+=`<div class="ln"><span>Esperada (tabelas)</span><span>${rs(e.total)}</span></div>`;
  if(ant&&ant.mensal[k]!=null){ const d=ant.dif[k]; h+=`<div class="ln"><span>RBC anterior</span><span>${rs(ant.mensal[k])}</span></div>`+(d?`<div class="ln"><span>Diferença</span><span>${rs(d.d)}</span></div><div class="cz"><b>Provável causa:</b> ${esc(ant.cs[k]||'não identificada')}</div>`:''); }
  if(l.fonte) h+=`<div class="ln"><span>PSS descontada / sobre a RBC</span><span>${valMapa(l.pssFicha)} / ${valMapa(l.pssCalc)}</span></div>`;
  else h+='<div class="cz">Sem ficha: valor pela tabela de remuneração.</div>';
  if(modo==='esp'&&S.cmp){ const c=S.cmp.find(x=>x.comp===k); if(c&&c.itens.length) h+=`<div class="cz"><b>Pago × esperado:</b> ${c.itens.slice(0,4).map(i=>esc(nome(i.cat).toLowerCase())+' '+rs(i.dif)).join('; ')}</div>`; }
  if(l.ajustes&&l.ajustes.length) h+=`<div class="cz"><b>Ajuste da calculadora:</b> ${esc(l.ajustes.join('; '))}</div>`;
  return h+'<div class="cz">Clique para ver a composição.</div>';
}
function renderDetalhe(C){
  const R=S.res, el=$('detalhe'); if(!S.sel){ el.hidden=true; return; } el.hidden=false;
  if(S.sel.startsWith('GN')){ const g=R.gns.find(x=>'GN'+x.ano===S.sel); if(!g){el.hidden=true;return;}
    el.innerHTML=`<h3 style="margin:0 0 8px">13º de ${g.ano}</h3><div style="max-width:460px"><div class="lin"><span>Base: remuneração de ${mesTxt(g.baseComp)}${g.obs?', sem VPI':''}</span><span>${rs(g.base)}</span></div><div class="lin"><span>Meses no ano</span><span>${g.avos}/12</span></div><div class="lin tot"><span>Valor na RBC</span><span>${rs(g.valor)}</span></div></div>`; return; }
  const l=R.linhas.find(x=>x.comp===S.sel); if(!l){ el.hidden=true; return; }
  const s=C.sit[l.comp], e=S.espBy[l.comp];
  const cats=[...new Set([...Object.keys(e?e.v:{}),...Object.keys(l.bruto||{}),...Object.keys(l.v)])].filter(c=>(e&&Math.abs(e.v[c]||0)>=0.005)||Math.abs((l.bruto||{})[c]||0)>=0.005||Math.abs(l.v[c]||0)>=0.005);
  const ordem=RBC.REMUN.concat(['VPNI_JUD_SEM_PSS']); cats.sort((a,b)=>(ordem.indexOf(a)+1||99)-(ordem.indexOf(b)+1||99));
  const linhas=cats.map(c=>{ const ve=e?(e.v[c]||0):null, vp=(l.bruto||{})[c]||0, dif=e&&Math.abs(vp-ve)>0.05&&!((S.cmp||[]).find(m=>m.comp===l.comp)||{fora:[]}).fora.some(i=>i.cat===c); return `<tr${dif?' class="dif"':''}><td class="l">${esc(nome(c))}</td>${e?`<td>${f2(ve||null)}</td>`:''}<td>${f2(vp||null)}</td><td>${f2(l.v[c]||null)}</td></tr>`; }).join('');
  const ajTxt=l.ajustes?`<div class="aviso info"><span class="ic">i</span><div>Pela tabela neste mês: ${esc(l.ajustes.join('; '))}. A coluna "Pago" mostra a ficha.</div></div>`:'';
  const tabTxt=l.daTabela?`<div class="aviso info"><span class="ic">i</span><div>Competência anterior a 07/1994: a RBC usa a tabela de remuneração (coluna "Esperado"); a ficha fica só como conferência.</div></div>`:'';
  const parc=l.parcialInferido&&l.parcialInferido.length?`<div class="aviso info"><span class="ic">i</span><div>Data a confirmar: ${l.parcialInferido.map(p=>esc(nome(p.cat))+(p.diaInicio?' a partir do dia '+p.diaInicio:'')).join('; ')}.</div></div>`:'';
  const txt={ok:'A contribuição descontada confere com a esperada.',comp:'Há diferença na contribuição deste mês, mas o ano confere. Em geral é atrasado: a contribuição é descontada no mês em que ele é pago.',att:'O ano não confere. Veja a provável causa no quadro "Anos com diferença" e confira a composição abaixo.',nv:'Antes de '+mesTxt(R.regras.conferirDesde)+' a calculadora não modela as alíquotas e devoluções da época; a contribuição do mês não é verificada.',none:'Não há ficha para este mês. Envie a ficha correspondente (área de envio da etapa 1).'}[s];
  const info=e?[e.ref&&'enquadramento '+e.ref, e.funcao&&'função '+e.funcao, e.subst&&'substituição '+e.subst, e.vpni&&'VPNI '+e.vpni, e.aq&&'AQ '+e.aq, e.atsPct&&'ATS '+(e.atsPct*100).toLocaleString('pt-BR')+'%'].filter(Boolean).join(' · '):'';
  el.innerHTML=`<h3 style="margin:0 0 4px">${mesTxt(l.comp)}${moedaDe(l.comp)!=='R$'?` <span class="tag info">valores em ${moedaDe(l.comp)} · fora da média</span>`:''}</h3>${info?`<p class="small" style="margin:0 0 4px">Pelos relatórios: ${esc(info)}</p>`:''}<p class="muted small" style="margin:0">${txt}</p>${tabTxt}${ajTxt}${parc}
   <div class="cols2"><div><div class="tw" style="max-height:none"><table><thead><tr><th class="l">Parcela</th>${e?'<th>Esperado</th>':''}<th>Pago</th><th>Na RBC</th></tr></thead><tbody>${linhas||'<tr><td class="l">Sem valores</td></tr>'}</tbody>
     <tfoot><tr class="tot"><td class="l">Remuneração de contribuição</td>${e?`<td>${f2(e.total)}</td>`:''}<td></td><td>${f2(l.total)}</td></tr></tfoot></table></div>
     ${e?'<p class="muted small" style="margin:6px 0 0">"Pago" é o valor da ficha já ligado ao mês de origem, antes das regras de incidência; "Na RBC", o que entra na relação.</p>':''}</div>
   <div><b class="small">Contribuição previdenciária</b><div class="lin"><span>Descontada na ficha</span><span>${l.fonte?rs(l.pssFicha):'—'}</span></div><div class="lin"><span>Calculada sobre a RBC</span><span>${rs(l.pssCalc)}</span></div><div class="lin tot"><span>Diferença</span><span>${l.fonte&&l.conferir?rs(l.dif):'—'}</span></div>${e?`<div class="lin"><span>Calculada sobre a esperada</span><span>${rs(e.pss)}</span></div>`:''}${(()=>{ const b=baseBE(l); return b!=null&&Math.abs(b-l.total)>0.005?`<div class="lin"><span>Base do benefício especial (contribuição devolvida em ${fracDevolvida(l.comp).dias} dia(s))</span><span>${rs(b)}</span></div>`:''; })()}</div></div>`;
}
function renderTabela(C){
  if(!$('tabelaBox').open || !S.res) return;
  const R=S.res, ver=$('verParcelas').checked;
  const usadas=ver?RBC.REMUN.filter(c=>R.linhas.some(l=>l.v[c])):[];
  const gnPor={}; for(const g of R.gns) gnPor[g.depois]=g;
  const sitHtml={ok:'<span class="sit ok">Confere</span>',comp:'<span class="sit comp">Compensada no ano</span>',att:'<span class="sit att">Verificar</span>',nv:'<span class="sit none">Não verificado</span>',none:'<span class="sit none">Sem ficha</span>'};
  const temE=!!S.esp, temM=R.linhas.some(l=>!naMedia(l.comp));
  let rows='';
  for(const l of R.linhas){
    const e=S.espBy[l.comp];
    rows+=`<tr class="${!l.fonte?'sem':''}"><td class="l">${mesTxt(l.comp)}</td>${temM?`<td class="l">${moedaDe(l.comp)}</td>`:''}${usadas.map(c=>`<td>${f2(l.v[c])}</td>`).join('')}<td><b>${f2(l.total)}</b></td>${temE?`<td>${e?f2(e.total):''}</td>`:''}<td>${l.fonte?f2(l.pssFicha):''}</td><td>${f2(l.pssCalc)}</td><td class="l">${sitHtml[C.sit[l.comp]]}${l.conferir&&l.fonte&&Math.abs(l.dif)>0.5?' <span class="muted small">'+f2(l.dif)+'</span>':''}</td></tr>`;
    const g=gnPor[l.comp]; if(g) rows+=`<tr class="gn"><td class="l">13º ${g.ano}</td>${temM?'<td></td>':''}${usadas.map(()=>'<td></td>').join('')}<td>${f2(g.valor)}</td>${temE?'<td></td>':''}<td></td><td></td><td class="l">${g.avos}/12</td></tr>`;
  }
  $('resultado').innerHTML=`<div class="tw"><table><thead><tr><th class="l">Mês</th>${temM?'<th class="l">Moeda</th>':''}${usadas.map(c=>`<th>${esc(CURTO[c]||c)}</th>`).join('')}<th>Remuneração (RBC)</th>${temE?'<th>Esperada</th>':''}<th>PSS descontada</th><th>PSS sobre a RBC</th><th class="l">Contribuição</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
$('tabelaBox').addEventListener('toggle',()=>renderTabela(contagens()));
$('verParcelas').onchange=()=>renderTabela(contagens());

// ------------------------------------------------------------ escolhas salvas
function baixar(blob,nomeArq){ const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=nomeArq; document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500); }
$('x_dec').onclick=()=>{
  const sv={versao:2, devol:S.devol, regras:getRegras(), cats:S.cats, manual:S.manual, ignorar:S.ignorar, ack:S.ack, rel:S.rel,
    servidor:{cargo:$('cargo').value, especialidade:$('especialidade').value, espDesde:$('espDesde').value, inicio:$('inicio').value, fim:$('fim').value}};
  baixar(new Blob([JSON.stringify(sv,null,1)],{type:'application/json'}),'escolhas_rbc.json');
  $('x_msg').textContent='Escolhas salvas (relatórios conferidos, distribuições e regras). Para refazer, envie a mesma ficha e abra este arquivo.'; };
$('x_load').onclick=()=>$('decfile').click();
$('decfile').onchange=async e=>{ const f=e.target.files[0]; if(!f) return; try{ const d=JSON.parse(await f.text());
  setRegras(Object.assign({},RBC.REGRAS_PADRAO,d.regras||{})); S.cats=d.cats||{}; S.manual=d.manual||[]; S.ignorar=d.ignorar||{}; S.ack=d.ack||{}; if(d.devol) S.devol=d.devol;
  if(d.rel) for(const t of TIPOS_REL) S.rel[t]=d.rel[t]||[];
  const sv=d.servidor||{inicio:d.inicio,fim:d.fim}; for(const k of ['cargo','especialidade','espDesde','inicio','fim']) if(sv[k]!=null) $(k).value=sv[k];
  renderRelTabelas(); calc(); $('x_msg').textContent='Escolhas aplicadas.'; }catch(err){ $('x_msg').textContent='Este arquivo não é um arquivo de escolhas da calculadora.'; } e.target.value=''; };

// ------------------------------------------------------------ exportação (modelo DIPROF)
const COLS = { C:['VB','SUBSIDIO'], D:['DIF2886'], E:['GEXTRA'], F:['GAJ'], G:['APJ'], H:['REDUTOR'], J:['ATS'], K:['VPI','VPI_DED'], M:['VPNI'], N:['VPNI_JUD'], Q:['FC','SUBST','V1323_FC','FC_PREV'], R:['V1323_VB'], S:['V1323_GAJ'], T:['V1323_ATS'], U:['V1323_VPNI'], V:['AQ','AQ_TREIN'], W:['GAE','GAS'], AA:['FALTAS','V1198'] };
const HEAD = { A:' ', B:'CLASSE/ PADRÃO', C:'Vencimento', D:'Dif. Lei 8622/8627', E:'Grat Extraordinária 170%', F:'GAJ / Abono', G:'APJ', H:'(Redutor)', I:'ATS (%)', J:'ATS- Valor', K:'VPI', L:'VPNI', M:'VPNI-Valor', N:'VPNI Judicial', O:'Função', P:'Substituição', Q:'Valor - FC/Subst', R:'13,23% Vencimento', S:'13,23% GAJ', T:'13,23% ATS', U:'13,23% VPNI', V:'AQP', W:'GAE/GAS', X:'Remuneração', Y:'Fator de conversão', Z:'Remuneração em real', AA:'Outros (faltas / 11,98%)' };
const SOMA = ['C','D','E','F','G','H','J','K','M','N','Q','R','S','T','U','V','W'];
$('x_rbc').onclick=async()=>{
  const R=S.res; if(!R) return;
  const btn=$('x_rbc'); btn.disabled=true; btn.textContent='Gerando…';
  try{
    const wb=new ExcelJS.Workbook(); wb.creator='Calculadora de RBC — TRT-17';
    const ws=wb.addWorksheet('RBC',{views:[{state:'frozen',ySplit:4,xSplit:1}]});
    const temOutros=R.linhas.some(l=>l.v.FALTAS||l.v.V1198);
    const letras=['A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z'].concat(temOutros?['AA']:[]);
    const temPre=R.linhas.some(l=>!naMedia(l.comp)); const cMoeda=temOutros?'AB':'AA', cMedia=temOutros?'AC':'AB';
    if(temPre){ letras.push(cMoeda,cMedia); HEAD[cMoeda]='Moeda'; HEAD[cMedia]='Entra na média'; }
    const cBE=temPre?(temOutros?'AD':'AC'):(temOutros?'AB':'AA'); letras.push(cBE); HEAD[cBE]='Base p/ benefício especial';
    const nm=$('nome').value.trim(), cargo=$('cargo').value;
    const fd=d=>d?d.split('-').reverse().join('-'):'';
    const espTxt={SEGURANCA:'Agente de segurança / polícia judicial',OFICIAL:'Oficial de justiça'}[$('especialidade').value];
    ws.getCell('A1').value=nm||'(nome)'; ws.getCell('A1').font={bold:true,size:12};
    ws.getCell('A2').value=[cargo,espTxt].filter(Boolean).join(' — ');
    ws.getCell('A3').value=`Período de ${fd(iniEf())} a ${fd(fimEf())}`;
    letras.forEach(c=>{ const cell=ws.getCell(c+'4'); cell.value=HEAD[c]; cell.font={bold:true,size:9}; cell.alignment={wrapText:true,vertical:'middle',horizontal:'center'}; cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE4EDF3'}}; cell.border={bottom:{style:'thin'}}; });
    ws.getRow(4).height=42;
    const somaCols=SOMA.concat(temOutros?['AA']:[]);
    let r=5; const linhaDe={}; const gnPor={}; for(const g of R.gns) gnPor[g.depois]=g;
    const cod=s=>String(s||'').split(' / ').map(x=>x.replace(/\s*\(.*$/,'')).filter(Boolean).join(' / ');
    for(const l of R.linhas){
      const y=+l.comp.slice(0,4), m=+l.comp.slice(5,7), e=S.espBy[l.comp];
      ws.getCell('A'+r).value=new Date(Date.UTC(y,m-1,1)); ws.getCell('A'+r).numFmt='mmm-yy';
      ws.getCell('B'+r).value=e&&e.ref?e.ref:(l.ref||'').replace(' (inferido)','');
      if(e){ if(e.vpni) ws.getCell('L'+r).value=e.vpni.replace(/\s*\(\d+\/\d+ judicial\)/g,''); if(e.funcao) ws.getCell('O'+r).value=cod(e.funcao); if(e.subst) ws.getCell('P'+r).value=e.subst; }
      for(const [c,cats] of Object.entries(COLS)){ if(c==='AA'&&!temOutros) continue; const v=cats.reduce((s,k)=>s+(l.v[k]||0),0); if(Math.abs(v)>=0.005) ws.getCell(c+r).value=RBC.r2(v); }
      if(l.atsPct) ws.getCell('I'+r).value=l.atsPct;
      const notas=[];
      if(l.parcialInferido && l.parcialInferido.length) notas.push('Data a confirmar: '+l.parcialInferido.map(p=>nome(p.cat)+(p.diaInicio?' a partir do dia '+p.diaInicio:'')).join('; '));
      if(l.daTabela) notas.push('Valores da tabela de remuneração (competência anterior a 07/1994)');
      if(l.ajustes) notas.push('Pela tabela: '+l.ajustes.join('; '));
      if(!l.fonte) notas.push('Sem ficha financeira para esta competência');
      if(notas.length) ws.getCell('B'+r).note=notas.join('. ');
      { const soma=somaCols.map(c=>c+r).join('+'); ws.getCell('X'+r).value={formula:l.tetoRGPS!=null?`MIN(${soma},${l.tetoRGPS})`:soma, result:l.total};
        if(l.tetoRGPS!=null) ws.getCell('X'+r).note=`Base limitada ao teto do RGPS (${fmt.format(l.tetoRGPS)}) — regime de previdência complementar`;
        else if(l.semFicha) ws.getCell('X'+r).note='Sem ficha para este mês: remuneração esperada pela tabela'; }
      if(naMedia(l.comp)){ ws.getCell('Y'+r).value=1; ws.getCell('Z'+r).value={formula:`X${r}/Y${r}`, result:l.total}; }
      if(temPre){ ws.getCell(cMoeda+r).value=moedaDe(l.comp); ws.getCell(cMedia+r).value=naMedia(l.comp)?'sim':'não'; }
      { const b=baseBE(l); if(b!=null){ const {dias,n}=fracDevolvida(l.comp); ws.getCell(cBE+r).value=dias?{formula:dias>=n?'0':`ROUND(X${r}/${n}*${n-dias},2)`,result:b}:{formula:`X${r}`,result:b}; if(dias) ws.getCell(cBE+r).note=`Contribuição devolvida em ${dias} de ${n} dia(s): fora da base do benefício especial`; } }
      linhaDe[l.comp]=r; r++;
      const g=gnPor[l.comp];
      if(g){ const rb=linhaDe[g.baseComp]; ws.getCell('A'+r).value='GN'; ws.getCell('B'+r).value=g.avos<12?g.avos+'/12':'';
        const base=g.obs==='sem VPI'?`(X${rb}-K${rb})`:`X${rb}`; let f=g.avos<12?`ROUND(${base}/12*${g.avos},2)`:base; if(g.tetoRGPS!=null) f=`MIN(${f},${g.tetoRGPS})`;
        if(g.daFicha){ ws.getCell('X'+r).value=g.valor; ws.getCell('X'+r).note='13º pelo valor pago na ficha (gratificação natalina do ano, sem o adiantamento)'; } else ws.getCell('X'+r).value={formula:f,result:g.valor}; if(naMedia(g.depois)){ ws.getCell('Y'+r).value=1; ws.getCell('Z'+r).value={formula:`X${r}/Y${r}`,result:g.valor}; }
        ws.getRow(r).font={bold:true}; r++; }
    }
    const ultima=r-1;
    for(let i=5;i<=ultima;i++){ for(const c of letras.slice(2)) if(!['I','L','O','P','Y',cMoeda,cMedia].includes(c)) ws.getCell(c+i).numFmt='#,##0.00'; ws.getCell('I'+i).numFmt='0.0%'; }
    r+=1;
    const notas=[];
    if($('processo').value.trim()) notas.push('Processo: '+$('processo').value.trim());
    const rg=getRegras();
    notas.push(`Regras: 11,98% de ${rg.ajuste1198Desde} a ${rg.ajuste1198Ate||'—'}; FC/substituição até ${rg.fcAte}; ATS a partir de ${rg.atsDesde}; GAS ${rg.gas?'incide':rg.gasAte?'incide até '+rg.gasAte:'não incide'}; AQ-Treinamento ${rg.aqTrein==='ficha'?'conforme a ficha (entra no ano em que houve contribuição sobre ele'+(Object.keys(R.aqTreinAnos||{}).length?': '+(Object.entries(R.aqTreinAnos).filter(e=>e[1]).map(e=>e[0]).join(', ')||'nenhum ano'):'')+')':rg.aqTrein?'incide':'não incide'}; faltas ${rg.descontarFaltas?'descontadas':'não descontadas'}; GN a partir de ${rg.gnDesde||'—'}${rg.gnSemVPIAte?', sem VPI até '+rg.gnSemVPIAte:''}; pro rata pelos dias do mês a partir de ${rg.divisorDiasDesde} (Res. CSJT 211/2017; antes, mês de 30 dias); GAE a partir de ${S.gaeAuto||rg.gaeDesde||'2008-12'}${S.gaeAuto?' (antes de 12/2008 porque a ficha descontou contribuição sobre ela)':''}; AQ e AQ-Treinamento conferidos pela ficha: direito presumido quando pagos, valor devido pela tabela da carreira.`);
    if(R.linhas.some(l=>l.daTabela)) notas.push(`Até ${mesTxt(rg.tabelaAte)}, valores pelas tabelas de remuneração da época (prática da DIPROF), com pro rata pelos dias do mês; função, substituição e lançamentos sem tabela conforme a ficha ou informados.`);
    { const comBE=R.linhas.filter(l=>{const b=baseBE(l); return b!=null&&b>0;}).length, dv=S.devol.filter(p=>p.aplicar!==false&&p.ini&&p.fim);
      notas.push(`Base p/ benefício especial (Lei 12.618/2012, art. 3º, § 2º): remuneração das competências a partir de 07/1994 com contribuição mantida; ${dv.length?'excluídos os períodos de contribuição devolvida: '+dv.map(p=>fd(p.ini)+' a '+fd(p.fim)).join('; ')+' (pro rata pelos dias do mês)':'sem períodos de contribuição devolvida informados'}. Competências com base positiva: ${comBE} (13º não incluído).`); }
    if(R.linhas.some(l=>l.ajustes)) notas.push(`Pela tabela (modelo da DIPROF), nas competências indicadas: ${rg.vpniTabela!==false?'VPNI conforme o relatório de VPNI, exceto dez/1999 a dez/2005 (VPNI judicial sem contribuição: valor da ficha); ':''}${rg.fcTabela!==false?'função e redutor até '+mesTxt(rg.fcAte)+'; ':''}parcelas do cargo efetivo nos meses sem vencimento na ficha.`);
    if(temPre) notas.push('Competências anteriores a 07/1994 na moeda da época, sem conversão (fator e remuneração em real em branco). A média da aposentadoria considera só as competências a partir de 07/1994 (Lei 10.887/2004, art. 1º; EC 103/2019, art. 26).');
    notas.push('Valores conforme a ficha financeira (remuneração paga). Classe/padrão, VPNI, função e substituição conforme os relatórios do RH. Divergências entre o pago e o esperado na aba "Esperada x paga".');
    for(const m of S.manual) notas.push(`Distribuição manual: ${nome(m.cat)} ${m.modo==='percentualVB'?(m.pct*100).toLocaleString('pt-BR')+'% do vencimento':'R$ '+f2(m.valor)+(m.modo==='unidade'?' em parcelas de '+f2(m.unidade):' em partes iguais')} de ${fd(m.ini)} a ${fd(m.fim)}${m.origem&&m.origem!=='manual'?' (pago em '+m.origem+')':''}.`);
    for(const a of Object.values(S.ack)) notas.push(`Desconsiderado: ${a.desc||nome(a.cat)}, R$ ${f2(a.valor)} pago em ${mesTxt(a.comp)}.`);
    for(const a of Object.values(S.ignorar)) notas.push(`Desconsiderado: atrasado de ${nome(a.cat)}, R$ ${f2(a.valor)} pago em ${mesTxt(a.comp)}.`);
    const pendN=R.pend.filter(p=>!S.ack[p.id]&&!pendAutoMotivo(p)).length; if(pendN) notas.push(`Valores sem mês não distribuídos: ${pendN} (ver aba Ajustes).`);
    notas.push('Gerado pela Calculadora de RBC. Conferência da contribuição na aba "Conferência PSS".');
    for(const t of notas){ ws.getCell('A'+r).value=t; ws.getCell('A'+r).font={size:9,italic:true}; r++; }
    const larg={A:9,B:10,I:7,L:16,O:9,P:9,Y:7,[cBE]:13}; letras.forEach(c=>ws.getColumn(c).width=larg[c]||10.5);
    ws.pageSetup={orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9};

    const C=contagens();
    const wc=wb.addWorksheet('Conferência PSS',{views:[{state:'frozen',ySplit:1}]});
    wc.columns=[{header:'Competência',key:'c',width:12},{header:'Remuneração (RBC)',key:'t',width:16},{header:'PSS descontada (ficha)',key:'f',width:18},{header:'PSS sobre a RBC',key:'p',width:16},{header:'Diferença',key:'d',width:12},{header:'Diferença acumulada',key:'a',width:18},{header:'Situação',key:'o',width:30}];
    for(const l of R.linhas) wc.addRow({c:l.comp,t:l.total,f:l.fonte?l.pssFicha:null,p:l.pssCalc,d:l.conferir&&l.fonte?l.dif:null,a:l.acumDif,o:SIT_TXT[C.sit[l.comp]]});
    wc.addRow({}); wc.addRow({c:'Ano',f:'PSS ficha',p:'PSS sobre a RBC',d:'Diferença'}).font={bold:true};
    for(const a of R.porAno) wc.addRow({c:a.ano,f:a.pssFicha,p:a.pssCalc,d:a.dif,o:(!a.conferir?'não verificado':'')+(a.mesesSemFicha?' '+a.mesesSemFicha+' mês(es) sem ficha':'')});
    wc.getRow(1).font={bold:true}; ['B','C','D','E','F'].forEach(c=>wc.getColumn(c).numFmt='#,##0.00');

    if(S.esp){
      const cats=[...new Set(S.esp.linhas.flatMap(l=>Object.keys(l.v)))];
      const ordem=RBC.REMUN.concat(['VPNI_JUD_SEM_PSS']); cats.sort((a,b)=>(ordem.indexOf(a)+1||99)-(ordem.indexOf(b)+1||99));
      const we=wb.addWorksheet('Esperada',{views:[{state:'frozen',ySplit:1,xSplit:1}]});
      we.columns=[{header:'Competência',width:12},{header:'Classe/padrão',width:12},{header:'Função',width:12},{header:'Substituição',width:12},{header:'VPNI',width:24},{header:'ATS (%)',width:8}].concat(cats.map(c=>({header:CURTO[c]||nome(c),width:12})),[{header:'Remuneração esperada',width:16},{header:'PSS esperada',width:13},{header:'Remuneração paga (RBC)',width:16},{header:'Diferença',width:12}]);
      for(const l of S.esp.linhas){ const rl=R.linhas.find(x=>x.comp===l.comp);
        we.addRow([l.comp,l.refCurta,cod(l.funcao),l.subst,l.vpni,l.atsPct||null].concat(cats.map(c=>l.v[c]||null),[l.total,l.pss,rl?rl.total:null,rl?RBC.r2(rl.total-l.total):null])); }
      we.getRow(1).font={bold:true}; we.getRow(1).alignment={wrapText:true,vertical:'middle'}; we.getColumn(6).numFmt='0.0%';
      for(let i=7;i<=6+cats.length+4;i++) we.getColumn(i).numFmt='#,##0.00';
      if(S.esp.avisos.length){ we.addRow([]); for(const a of S.esp.avisos) we.addRow(['Aviso',a.texto+': '+faixas(a.meses)]); }
      const wx=wb.addWorksheet('Esperada x paga',{views:[{state:'frozen',ySplit:1}]});
      wx.columns=[{header:'Competência',width:12},{header:'Parcela',width:30},{header:'Situação',width:30},{header:'Esperado',width:13},{header:'Pago (ficha)',width:13},{header:'Pago − esperado',width:15}];
      for(const m of (S.cmp||[])) for(const i of m.itens) wx.addRow([m.comp,GRUPO_NOME[i.cat]||nome(i.cat),(SIT_CMP[i.sit]||[,i.sit])[1],i.esperado,i.recebido,i.dif]);
      for(const m of (S.cmp||[])) for(const i of m.fora||[]) wx.addRow([m.comp,GRUPO_NOME[i.cat]||nome(i.cat),'Fora da base do PSS (não conta)',i.esperado,i.recebido,i.dif]);
      wx.getRow(1).font={bold:true}; [4,5,6].forEach(c=>wx.getColumn(c).numFmt='#,##0.00');
      wx.autoFilter={from:'A1',to:'F1'};
    }

    const wa=wb.addWorksheet('Ajustes');
    wa.columns=[{header:'Tipo',width:20},{header:'Parcela',width:28},{header:'Pago em',width:10},{header:'Competência',width:12},{header:'Valor',width:12},{header:'Fração do mês',width:12},{header:'Início deduzido',width:14},{header:'Observação',width:40}];
    const tipo={retroativo:'atrasado distribuído',manual:'distribuição manual',pico:'atrasado no mês'};
    for(const l of R.log) for(const a of (l.aloc||[])) wa.addRow([tipo[l.tipo]||l.tipo,nome(l.cat),l.pagoEm||'',a.comp,a.valor,a.fracao<1?a.fracao:null,a.diaInicio?'dia '+a.diaInicio:'',a.fonteNivel||'']);
    for(const p of R.pend){ const au=pendAutoMotivo(p); wa.addRow(['sem mês',nome(p.cat),p.comp,'',p.valor,null,'',S.ack[p.id]?'desconsiderado':au?'não incluído: '+au:'não incluído na RBC']); }
    for(const l of R.log.filter(x=>x.tipo==='estorno')) wa.addRow(['estorno',nome(l.cat),l.comp,'',l.valor,null,'','anulado pelo estorno de '+l.compEstorno]);
    for(const a of Object.values(S.ignorar)) wa.addRow(['atrasado desconsiderado',nome(a.cat),a.comp,'',a.valor,null,'','não incluído na RBC']);
    for(const p of R.passivos) wa.addRow(['passivo',p.desc,p.comp,'',p.valor,null,'',S.ack[p.id]?'desconsiderado':'não incluído salvo distribuição manual']);
    wa.getRow(1).font={bold:true}; wa.getColumn(5).numFmt='#,##0.00'; wa.getColumn(6).numFmt='0.0%';

    if((S.gnCert||[]).some(x=>x.valor>0)){
      const wg=wb.addWorksheet('Certidão GN'); wg.columns=[{header:'Ano',width:8},{header:'Avos',width:8},{header:'Mês-base',width:12},{header:'Moeda',width:8},{header:'Valor',width:16},{header:'Por extenso',width:90}];
      for(const x of S.gnCert.filter(x=>x.valor>0)){ const m=moedaAno(x.ano); wg.addRow([+x.ano,x.avos+'/12',mesTxt(x.baseComp),m,x.valor,porExtenso(x.valor,m)]); }
      wg.getColumn(5).numFmt='#,##0.00'; wg.getRow(1).font={bold:true};
      wg.addRow([]); const rt=wg.addRow([$('gnCertTxt').value||textoCertidaoGN()]); wg.mergeCells(rt.number,1,rt.number,6); rt.getCell(1).alignment={wrapText:true,vertical:'top'}; rt.height=150;
    }
    const wr=wb.addWorksheet('Rubricas');
    wr.columns=[{header:'Código',width:10},{header:'Descrição',width:46},{header:'Lançamentos',width:12},{header:'Primeiro',width:10},{header:'Último',width:10},{header:'Soma',width:14},{header:'Categoria',width:28},{header:'Alterada',width:9}];
    for(const e of RBC.inventario(S.recs,S.cats)) wr.addRow([e.cod,e.desc,e.n,e.primeiro,e.ultimo,e.total,nome(e.cat),S.cats[e.cod+'|'+e.desc]?'sim':'']);
    wr.getRow(1).font={bold:true}; wr.getColumn(6).numFmt='#,##0.00';

    const buf=await wb.xlsx.writeBuffer();
    baixar(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'RBC_'+(nm?nm.split(/\s+/)[0]:'sem_nome')+'_'+iniEf().slice(0,4)+'-'+fimEf().slice(0,4)+'.xlsx');
    $('x_msg').textContent='Planilha gerada. Confira as abas "Conferência PSS" e "Esperada x paga" antes de juntar ao processo.';
  }catch(e){ console.error(e); $('x_msg').textContent='Não foi possível gerar a planilha: '+e.message; }
  btn.disabled=false; btn.textContent='Baixar RBC em Excel';
};

renderRelTabelas(); renderArqRel(); renderTudo();
// ------------------------------------------------------------ entrada única: pasta, .zip ou arquivos soltos
// Separa cada arquivo pelo conteúdo (não pelo nome): ficha financeira, CTC/declaração e relatórios do RH, RBC já emitida
// (para comparar). Documento digitalizado sem texto fica listado para leitura por imagem, se o usuário quiser.
const COPIA = /c[oó]pia|lav[ií]nia|\bmara\b|luan|renatha|DIPROF-|SEPROF-|\(\d\)|rascunho|conferi/i;
async function expandirZip(f){
  if(!window.JSZip) throw new Error('leitor de .zip indisponível (sem internet?)');
  const z=await JSZip.loadAsync(await f.arrayBuffer()), out=[];
  for(const [nome,e] of Object.entries(z.files)){ if(e.dir||/__MACOSX|(^|\/)\./.test(nome)) continue; const b=await e.async('blob'); const ff=new File([b],nome.split('/').pop()); ff.caminho=nome; if(/\.zip$/i.test(nome)) out.push(...await expandirZip(ff)); else out.push(ff); }
  return out;
}
async function arquivosDoDrop(dt){
  const itens=[...(dt.items||[])].map(i=>i.webkitGetAsEntry&&i.webkitGetAsEntry()).filter(Boolean);
  if(!itens.length) return [...dt.files];
  const out=[];
  const lerEntrada=async(en,cam)=>{
    if(en.isFile){ const f=await new Promise((ok,err)=>en.file(ok,err)); f.caminho=cam+f.name; out.push(f); }
    else if(en.isDirectory){ const r=en.createReader(); let lote; do{ lote=await new Promise((ok,err)=>r.readEntries(ok,err)); for(const x of lote) await lerEntrada(x,cam+en.name+'/'); }while(lote.length); }
  };
  for(const en of itens) await lerEntrada(en,'');
  return out;
}
async function classificar(f){
  const n=f.name;
  if(/^~\$|desktop\.ini|thumbs\.db/i.test(n)) return {tipo:'ignorado',motivo:'arquivo de sistema'};
  if(/\.(eml|msg|txt)$/i.test(n)&&!/\.txt$/i.test(n)) return {tipo:'ignorado',motivo:'e-mail'};
  if(/\.(doc|odt)$/i.test(n)) return {tipo:'ignorado',motivo:'Word antigo: salve como .docx ou PDF para comparar'};
  if(/\.docx$/i.test(n)){
    if(!window.JSZip) return {tipo:'ignorado',motivo:'leitor indisponível'};
    try{ const buf=await f.arrayBuffer(); const z=await JSZip.loadAsync(buf); const x=await z.file('word/document.xml').async('string'); const t=x.replace(/<[^>]+>/g,' ');
      if(CC&&CC.pareceRBC(t)){ const r=await CC.lerRBCDocx(JSZip,buf); if(Object.keys(r.mensal).length) return {tipo:'rbc',dados:r}; }
      return {tipo:'ignorado',motivo:/NATALINA/i.test(t)?'certidão de 13º (texto)':'documento sem tabela de RBC'};
    }catch(e){ return {tipo:'ignorado',motivo:'não foi possível ler'}; }
  }
  if(/\.pdf$/i.test(n)){
    let pg; try{ pg=(await pdfDoc(await f.arrayBuffer())).pages; }catch(e){ return {tipo:'ignorado',motivo:'PDF ilegível'}; }
    const txt=pg.map(p=>p.items.map(i=>i.str).join(' ')).join('\n'), chars=charsTexto(pg);
    if(chars<30&&/RBC|RELA..O DAS BASES|BASES DE C.LCULO|REMUNERA..O DE CONTRIBUI/i.test(n+' '+pg.map(p=>p.items.map(i=>i.str).join('')).join(' '))&&!pareceCTCImg(pg,n)) return {tipo:'ignorado',motivo:'RBC anterior digitalizada: não é lida para comparação (envie em .docx, PDF de texto ou planilha)'};
    if(chars<30&&!pareceCTCImg(pg,n)&&/(^|[^A-Z])AQP?([^A-Z]|$)|QUALIFICA/i.test(n)) return {tipo:'ignorado',motivo:'relatório de AQ digitalizado: o AQ é conferido pela ficha'};
    if(chars<30) return pareceCTCImg(pg,n)?{tipo:'img',sub:'CTC',motivo:'CTC digitalizada (imagem)'}:{tipo:'img',motivo:'digitalizado (imagem)'};
    if(CC&&CC.pareceRBC(txt)){ const r=CC.lerRBCPdf(pg); if(Object.keys(r.mensal).length) return {tipo:'rbc',dados:r}; }
    if(RBC.isFichaSGRH(pg)||RBC.isFichaAntigaPDF(pg)||RBC.isFolhaWebPorFolha(pg)||/Ficha Financeira|FICHA FINANCEIRA/.test(txt.slice(0,3000))) return {tipo:'ficha'};
    if(/^\s*(De|From):|Assunto:|Subject:|Enviado em|outlook\.(office|live)|mail\.google|\bPara:\s|\d+\s+anexos?\s*\(/im.test(txt.slice(0,1500))&&!/CERTIFICO|PER[ÍI]ODO DE CONTRIBUI/i.test(txt)) return {tipo:'ignorado',motivo:'e-mail'};
    const tp=RR.tipoRelatorio(pg); if(tp&&tp!=='AQ') return {tipo:'rel',sub:tp};
    return {tipo:'ignorado',motivo:'PDF não reconhecido'};
  }
  if(/\.(xlsx?|xlt[xm]?|xlsm|ods|csv)$/i.test(n)){
    try{
      if(/\.csv$/i.test(n)) return {tipo:'rel'};
      const wb=XLSX.read(await f.arrayBuffer(),{type:'array'});
      // planilha de trabalho da DIPROF ("Relação de Remuneração de Contribuição"): é RBC anterior, mesmo que outra aba
      // traga lançamentos de ficha (já veio aba com a ficha de outro servidor, sobra de modelo)
      { const topo=wb.SheetNames.map(sn=>XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,raw:false,defval:''}).slice(0,8).flat().join(' ')).join(' ');
        if(/RELA..O DE REMUNERA..O DE CONTRIBUI|RELA..O DAS BASES DE C.LCULO|PROGRESS.O REAL/i.test(topo)||/PROGRESS.O REAL/i.test(wb.SheetNames.join(' '))){
          const abas=wb.SheetNames.map(sn=>({nome:sn,rows:XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,raw:true,defval:null})}));
          const r=CC&&CC.lerRBCPlanilha(abas); if(r) return {tipo:'rbc',dados:r}; return {tipo:'ignorado',motivo:'planilha de trabalho da DIPROF sem tabela de RBC legível'}; } }
      for(const sn of wb.SheetNames){ const rows=XLSX.utils.sheet_to_json(wb.Sheets[sn]); if(rows.length&&(RBC.isBigGrid(rows)||('Código Rubrica' in rows[0])||RBC.isLongDB(rows))) return {tipo:'ficha',linhas:rows.length};
        if(RBC.isRelRemuneracao(rows)) return {tipo:'ficha',sub:'relatório de remuneração do SGRH',rel:true}; }
      const abas=wb.SheetNames.map(sn=>({nome:sn,rows:XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,raw:true,defval:null})}));
      const r=CC&&CC.lerRBCPlanilha(abas); if(r) return {tipo:'rbc',dados:r};
      const m2=[].concat(...wb.SheetNames.map(sn=>XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,raw:false,dateNF:'dd/mm/yyyy',defval:''})));
      if(RR.tabelaRelatorio(m2,n).tipo) return {tipo:'rel'};
      return {tipo:'ignorado',motivo:'planilha não reconhecida'};
    }catch(e){ return {tipo:'ignorado',motivo:'planilha ilegível'}; }
  }
  return {tipo:'ignorado',motivo:'formato não usado'};
}
async function lerTudo(lista){
  S.lendo=true; renderTudo();
  try{ await lerTudo0(lista); }
  catch(e){ console.error(e); $('tudoSt').innerHTML='Erro ao ler os arquivos: '+esc(e.message||String(e))+' — use os envios separados abaixo. (0 ignorado(s))'; }
  finally{ if(S.lendo){ S.lendo=false; renderTudo(); } }
}
async function lerTudo0(lista){
  let fs=[...lista]; if(!fs.length) return;
  const cargoAntes=$('cargo').value, espAntes=$('especialidade').value;
  const ul=$('filesTudo'); $('tudoSt').textContent='Separando '+fs.length+' arquivo(s)…';
  const zips=fs.filter(f=>/\.zip$/i.test(f.name)); fs=fs.filter(f=>!/\.zip$/i.test(f.name));
  for(const z of zips){ try{ fs.push(...await expandirZip(z)); }catch(e){ $('tudoSt').textContent=e.message; } }
  const grupos={ficha:[],rel:[],rbc:[],img:[],ignorado:[]};
  for(let i=0;i<fs.length;i++){ $('tudoSt').textContent=`Lendo ${i+1} de ${fs.length}: ${fs[i].name}`; const c=await classificar(fs[i]); c.f=fs[i]; grupos[c.tipo].push(c); }
  // cópias de trabalho por último: a leitura da ficha descarta meses já lidos
  grupos.ficha.sort((a,b)=>(a.rel?1:0)-(b.rel?1:0)||(COPIA.test(a.f.name)?1:0)-(COPIA.test(b.f.name)?1:0)||a.f.name.localeCompare(b.f.name));   // relatório do SGRH só completa o que a ficha não tem
  grupos.rel.sort((a,b)=>(a.sub==='CTC'?0:1)-(b.sub==='CTC'?0:1)||a.f.name.localeCompare(b.f.name));
  const ROT={ficha:'Ficha financeira',rel:'CTC / relatório',rbc:'RBC já emitida (comparação)',img:'Digitalizado',ignorado:'Ignorado'};
  // só há digitalizados: lê por imagem sem esperar o clique (é o único caminho para calcular)
  // ou não há CTC em texto nem ficha: a CTC digitalizada é a fonte do período e do ingresso
  // ou há CTC digitalizada e nenhuma CTC em texto: ela traz os dados da certidão (nome, CPF, mãe…), funções, substituições e progressão
  const semCTCtexto=!grupos.rel.some(c=>c.sub==='CTC');
  const soImg=grupos.img.length&&!grupos.ficha.length&&semCTCtexto;
  const lerImg=soImg?grupos.img:semCTCtexto?grupos.img.filter(c=>c.sub==='CTC'):[];
  for(const c of lerImg){ c.lida=true; c.motivo=c.sub==='CTC'?'digitalizada: lida por imagem — confira':'digitalizado: lido por imagem — confira'; }
  ul.innerHTML=Object.entries(grupos).flatMap(([t,l])=>l.map(c=>`<li><span class="tag ${t==='ignorado'||(t==='img'&&!c.lida)?'':'ok'}">${c.lida?(c.sub==='CTC'?'CTC / relatório':'Relatório'):ROT[t]}${c.sub&&c.sub!=='CTC'?' ('+esc(c.sub.toLowerCase())+')':c.sub==='CTC'?' (CTC)':''}</span> ${esc(c.f.caminho||c.f.name)}${c.motivo?` <span class="q">${esc(c.motivo)}</span>`:''}</li>`)).join('');
  let nOCR=0, errOCR=''; if(lerImg.length){ $('tudoSt').textContent='Lendo '+lerImg.length+' documento(s) digitalizado(s) por imagem — pode levar alguns minutos…';
    S.lendoImg=true; try{ await lerRelatorios(lerImg.map(c=>c.f)); } finally { S.lendoImg=false; }
    errOCR=S.relArqs.filter(a=>a.ocr&&a.erro).map(a=>a.nome+': '+a.erro).join('; ');
    nOCR=lerImg.length; grupos.img=grupos.img.filter(c=>!lerImg.includes(c)); }
  if(grupos.rel.length) await lerRelatorios(grupos.rel.map(c=>c.f));
  if(grupos.ficha.length) await lerArquivos(grupos.ficha.map(c=>c.f));
  for(const c of grupos.rbc) S.anteriores.push({nome:c.f.name,r:c.dados});
  // RBC certificada antes da planilha de trabalho; mais meses primeiro
  S.anteriores.sort((a,b)=>(a.r.fonte==='planilha'?1:0)-(b.r.fonte==='planilha'?1:0)||Object.keys(b.r.mensal).length-Object.keys(a.r.mensal).length);
  S.digitalizados.push(...grupos.img.map(c=>c.f));
  if(!$('nome').value){ const nm=(S.ctc&&S.ctc.nome)||(S.fichaInfo&&S.fichaInfo.nome)||(S.anteriores[0]&&S.anteriores[0].r.cab&&S.anteriores[0].r.cab.nome)||''; if(nm) $('nome').value=nm; }
  if(!$('processo').value&&S.ctc&&S.ctc.processo) $('processo').value=S.ctc.processo;
  let notaPres=presumirProgressao();
  if(!S.recs.length&&(S.rel.PROGRESSAO.length)) notaPres+=' Sem ficha financeira: a RBC sai da tabela de remuneração. Adicional de qualificação e 13,23% não constam da CTC — informe-os nas tabelas da etapa 1 se forem devidos.';
  calc();
  // cargo: o vencimento pago decide quando o usuário não informou; diverge da CTC → avisa
  let notaCargo='';
  if(!cargoAntes){ const v=cargoPelaFicha();
    if(v&&v.cargo!==$('cargo').value){ const ant=$('cargo').value, fonte=S.cargoAuto; $('cargo').value=v.cargo; S.cargoAuto='vencimento';
      notaCargo=ant?` Cargo ajustado para <b>${esc(v.cargo.toLowerCase())}</b> pelo vencimento pago (${v.votos} de ${v.n} meses); ${fonte==='CTC'?'a CTC':'a ficha'} indicava ${esc(ant.toLowerCase())} — confira.`:` Cargo deduzido do vencimento pago: <b>${esc(v.cargo.toLowerCase())}</b> — confira.`;
      calc(); } }
  if(!espAntes&&!$('especialidade').value){ const e=espPelaFicha();
    if(e){ $('especialidade').value=e.esp; $('espDesde').disabled=false; if(e.desde) $('espDesde').value=e.desde;
      notaCargo+=` Especialidade deduzida da ficha: <b>${e.esp==='OFICIAL'?'oficial de justiça (GAE)':'segurança (GAS)'}</b>${e.desde?' desde '+brData(e.desde):''} — confira.`; calc(); } }
  if($('fim').value&&S.recs.length){ const ult=S.recs.map(r=>r.comp).sort().pop();
    if(ult>RBC.addM($('fim').value.slice(0,7),2)) notaCargo+=` A ficha vai até ${ult.slice(5)}/${ult.slice(0,4)}, depois do desligamento informado (${brData($('fim').value)}${S.ctc&&S.ctc.fim===$('fim').value?', tirado da CTC':''}): se a certidão cobre também o vínculo seguinte, apague ou ajuste o desligamento.`; }
  // dois vínculos (ex.: técnico e depois analista): a tabela esperada usa o cargo de cada período
  if($('cargo').value&&iniEf()&&fimEf()){ const vs=[]; for(const p of progDaFicha($('cargo').value,iniEf(),fimEf())){ const cg=p.cargo||$('cargo').value; if(vs.length&&vs[vs.length-1].cg===cg) vs[vs.length-1].fim=p.fim; else vs.push({cg,ini:p.ini,fim:p.fim}); }
    const pc=S.rel.PROGRESSAO.filter(r=>r.fonte==='CTC'&&!r.revogada&&r.ini).sort((a,b)=>a.ini<b.ini?-1:1), vc=[];
    for(const r of pc){ const cg=r.cargo||$('cargo').value; if(vc.length&&vc[vc.length-1].cg===cg) vc[vc.length-1].fim=r.fim; else vc.push({cg,ini:r.ini,fim:r.fim}); }
    if(S.ctc&&S.ctc.provimentos>1&&vc.length>1) notaCargo+=` ${S.ctc.provimentos} provimentos na declaração: ${vc.map(v=>`<b>${esc(v.cg.toLowerCase())}</b> de ${brData(v.ini)}${v.fim?' a '+brData(v.fim):' em diante'}`).join(', ')}. A remuneração esperada usa a tabela do cargo de cada período.`;
    else if(vs.length>1) notaCargo+=` Vencimento de mais de um cargo na ficha: ${vs.map(v=>`<b>${esc(v.cg.toLowerCase())}</b> ${v.ini.slice(5,7)}/${v.ini.slice(0,4)} a ${v.fim?v.fim.slice(5,7)+'/'+v.fim.slice(0,4):'fim'}`).join(', ')}. A remuneração esperada e os meses sem vencimento usam a tabela do cargo de cada período — confira as datas de posse.`; }
  const falta=[]; if(!$('cargo').value) falta.push('o cargo'); if(!iniEf()) falta.push('o ingresso');
  // ficha exportada com número redondo de linhas (3.000, 5.000, 65.535…): o sistema pode ter cortado a exportação
  for(const c of grupos.ficha) if([1000,2000,3000,5000,10000,65535,65536].includes(c.linhas)){ const ult=S.recs.map(r=>r.comp).sort().pop();
    notaCargo+=` <b>A ficha ${esc(c.f.name)} tem exatamente ${c.linhas.toLocaleString('pt-BR')} linhas</b>: a exportação provavelmente foi cortada${ult?` (termina em ${ult.slice(5)}/${ult.slice(0,4)})`:''}. Exporte o restante; sem ficha, os meses seguintes saem da tabela.`; }
  // anotação 6 da DIPROF: VPNI judicial (ação do SINPOJUFES) de período anterior a 15/12/1999 depende do processo específico
  if(S.rel.VPNI.some(v=>/JUDIC/i.test(v.natureza||'')&&v.ini&&v.ini<'1999-12-15')) notaCargo+=' <b>VPNI judicial com efeitos antes de 15/12/1999</b> (ação do SINPOJUFES, período anterior à prescrição): solicite a informação do processo específico antes de emitir.';
  if(lacunasEf().length) notaCargo+=` Intervalo sem contribuição pela CTC: ${lacunasEf().map(x=>`${brData(x.ini)} a ${brData(x.fim)}`).join(', ')} (fora da RBC).`;
  notaCargo+=notaPres; S.notasEntrada=notaCargo.trim();
  $('tudoSt').innerHTML=`${grupos.ficha.length} ficha(s), ${grupos.rel.length+nOCR} CTC/relatório(s)${nOCR?` (${nOCR} lido(s) por imagem — confira)`:''}, ${grupos.rbc.length} RBC anterior(es), ${grupos.ignorado.length} ignorado(s).`+
    (grupos.img.length?` ${grupos.img.length} digitalizado(s) não lido(s) <button class="btn link" id="lerImg">ler como relatório de progressão (por imagem)</button>`:'')+
    (errOCR?` <b>Leitura por imagem falhou</b> (${esc(errOCR)}).`:'')+notaCargo+(falta.length?` <b>Informe ${falta.join(' e ')} abaixo.</b>`:'');
  if($('lerImg')) $('lerImg').onclick=async()=>{ const l=S.digitalizados.splice(0); await lerRelatorios(l); };
  S.lendo=false;
  if(S.res) irPara(2); else renderTudo();
}
{ const d=$('dropTudo'), f=$('fileTudo');
  d.onclick=()=>f.click();
  d.onkeydown=e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); f.click(); } };
  d.ondragover=e=>{e.preventDefault();d.classList.add('over');};
  d.ondragleave=()=>d.classList.remove('over');
  d.ondrop=async e=>{ e.preventDefault(); d.classList.remove('over'); lerTudo(await arquivosDoDrop(e.dataTransfer)); };
  f.onchange=e=>{ lerTudo(e.target.files); e.target.value=''; };
  $('escolherPasta').onclick=()=>$('pastaTudo').click();
  $('pastaTudo').onchange=e=>{ const l=[...e.target.files]; l.forEach(x=>x.caminho=x.webkitRelativePath); lerTudo(l); e.target.value=''; };
}

// ------------------------------------------------------------ comparação com a RBC anterior
// Provável causa de cada diferença: testa se ela bate (sozinha ou somada a outra) com as parcelas que costumam separar
// a RBC antiga da calculadora. Hipóteses de tabela saem de uma remuneração esperada recalculada com o item ligado.
function causasCmp(dif){
  const R=S.res, d0=dadosServidor(); if(!R) return {};
  const espT=d=>{ try{ const e=E.calcularEsperada(BASE,d,Object.assign(regrasCalc(),{aqTreinAnos:R.aqTreinAnos||{}})); const m={}; for(const l of e.linhas) m[l.comp]=l.total; return m; }catch(e){ return null; } };
  const base=d0&&espT(d0);
  const delta=(d)=>{ const t=d&&base&&espT(d); return t?k=>(t[k]||0)-(base[k]||0):null; };
  const tem=(lst,k)=>(lst||[]).some(r=>r.ini&&r.ini.slice(0,7)<=k&&(!r.fim||r.fim.slice(0,7)>=k));
  const hip=[];   // {txt, f:k=>valor que a RBC anterior teria a mais}
  if(d0){
    if(!S.rel.V1323.length){ const f=delta(Object.assign({},d0,{v1323:[{ini:'2015-01-01',fim:'2016-03-31'}]})); if(f) hip.push({txt:'13,23% não informado (tabela de 13,23% da etapa 1)',f}); }
    if(!S.rel.AQ.length) for(const [t,nm] of OPC.tipoAQ){ if(t==='GRADUACAO_TECNICO'&&!/T[ÉE]CNICO|AUXILIAR/.test(d0.cargo)) continue;
      const f=delta(Object.assign({},d0,{aq:[{ini:d0.inicio,fim:null,tipo:t}]})); if(f) hip.push({txt:`adicional de qualificação (${nm.toLowerCase()}) não informado`,f}); }
  }
  const lin=k=>R.linhas.find(l=>l.comp===k);
  // VPI absorvida pela Lei 13.317/2016 a partir de 21/07/2016 nas RRCs antigas (valores pagos); a calculadora segue a decisão do STJ.
  // Em jul/2016 a RBC anterior tem 20/30 da VPI: a diferença é a parte de 21 a 31/07.
  hip.push({txt:'VPI: a RBC anterior tirou a partir de 21/07/2016 (absorvida pela Lei 13.317/2016, valor pago); a calculadora mantém até 12/2018 (regra "VPI pela tabela", decisão do STJ)', f:k=>{ const l=lin(k); if(!(k>='2016-07'&&k<='2018-12'&&l&&l.v)) return 0; const v=l.v.VPI||0; return k==='2016-07'?-Math.round(100*v*10/30)/100:-v; }});
  // Sem ficha, a calculadora divide o mês da Lei 13.317 (tabela nova desde 21/07/2016) pelos dias do mês; as RRCs antigas, por 30.
  if(!S.recs.length){ const sv=k=>{ const l=lin(k); return l?(l.total!=null?l.total:l.rbc||0)-((l.v&&l.v.VPI)||0):null; };
    hip.push({txt:'mudança de tabela em 21/07/2016 (Lei 13.317): a RBC anterior dividiu o mês por 30 (20 dias na tabela antiga, 10 na nova); a calculadora usa os dias do mês', f:k=>{ if(k!=='2016-07') return 0; const a=sv('2016-06'), b=sv('2016-08'); return a!=null&&b!=null?-Math.round(100*(b-a)*(11/31-10/30))/100:0; }}); }
  hip.push({txt:'função ou substituição: a RBC anterior incluiu; sem opção do servidor ficam fora (Lei 10.887/2004, art. 4º, § 1º, VIII)', f:k=>{ const l=lin(k); return l&&l.bruto?(l.bruto.FC||0)+(l.bruto.SUBST||0):0; }});
  hip.push({txt:'GAS: a RBC anterior incluiu; a calculadora exclui (Tema 163 do STF)', f:k=>{ const l=lin(k); return l&&l.bruto?(l.bruto.GAS||0):0; }});
  const ini=iniEf(), fim=fimEf(), dm=k=>new Date(+k.slice(0,4),+k.slice(5,7),0).getDate();
  // um título de AQ só: o que explica mais meses (sozinho ou com outra causa). Evita "doutorado" num mês isolado
  // quando o resto do período é especialização + 13,23%.
  { const aqs=hip.filter(h=>/^adicional de qualif/.test(h.txt)), outras=hip.filter(h=>!/^adicional de qualif/.test(h.txt));
    if(aqs.length>1){ let best=null, bn=-1;
      for(const a of aqs){ let n=0; for(const x of dif){ const falta=x.ant-x.calc, tol=Math.max(1,Math.abs(x.ant)*0.001), va=a.f(x.k);
          if(Math.abs(va)<0.5) continue; if(Math.abs(va-falta)<=tol||outras.some(o=>Math.abs(va+o.f(x.k)-falta)<=tol)) n++; }
        if(n>bn){ bn=n; best=a; } }
      for(const a of aqs) if(a!==best) hip.splice(hip.indexOf(a),1); } }
  const out={};
  for(const x of dif){ const k=x.k, falta=x.ant-x.calc, tol=Math.max(1,Math.abs(x.ant)*0.001), l=lin(k), c=[];
    const hs=hip.map(h=>({txt:h.txt,v:h.f(k),f:h.f})).filter(h=>Math.abs(h.v)>0.5);
    const um=hs.find(h=>Math.abs(h.v-falta)<=tol);
    if(um) c.push(um.txt);
    else { let par=null; for(let i=0;i<hs.length&&!par;i++) for(let j=i+1;j<hs.length;j++){ if(hs[i].txt.slice(0,10)===hs[j].txt.slice(0,10)) continue; if(Math.abs(hs[i].v+hs[j].v-falta)<=tol){ par=[hs[i].txt,hs[j].txt]; break; } } if(par) c.push(...par); }
    if(!c.length){
      const teto=tetoRGPS(k);
      if(teto&&getRegras().tetoDesde&&k>=getRegras().tetoDesde.slice(0,7)&&Math.abs(x.calc-teto)<=1&&x.ant>x.calc) c.push('teto do RGPS: a calculadora limita a base ao teto (Lei 12.618/2012, art. 3º); a RBC anterior não limitou');
    }
    if(!c.length&&!S.recs.length&&x.calc>0){   // pro rata: 30 dias (RRCs antigas) × dias do mês (prática atual da DIPROF)
      const n=dm(k); let a=null;
      if(ini&&k===ini.slice(0,7)&&+ini.slice(8)>1){ const dI=+ini.slice(8), cheio=x.calc*n/(n-dI+1); a=cheio*Math.max(0,31-dI)/30; }
      if(fim&&k===fim.slice(0,7)&&+fim.slice(8)<n){ const dF=+fim.slice(8), cheio=x.calc*n/dF; a=cheio*Math.min(dF,30)/30; }
      const pr='pro rata do mês de ingresso/desligamento: a RBC anterior dividiu por 30; a calculadora usa os dias do mês (prática da DIPROF desde 2018)';
      if(a!=null&&Math.abs(a-x.ant)<=tol) c.push(pr);
      else if(a!=null){ const esc=a/x.calc, h=hs.find(h=>Math.abs(a+h.v*esc-x.ant)<=tol); if(h) c.push(pr,h.txt); }
    }
    if(!c.length){   // mês em que a parcela começa ou termina: a RBC anterior tem parte dela (pro rata)
      for(const h of hs){ const r=falta/h.v; if(r>0.02&&r<0.98){ const ant=dif.find(y=>y.k===RBC.addM(k,-1)), dep=dif.find(y=>y.k===RBC.addM(k,1));
        if((dep&&Math.abs(h.f(dep.k)-(dep.ant-dep.calc))<=Math.max(1,dep.ant*0.001))||(ant&&Math.abs(h.f(ant.k)-(ant.ant-ant.calc))<=Math.max(1,ant.ant*0.001))){ c.push(h.txt+' — mês em que começa ou termina (proporcional a '+Math.round(r*30)+'/30)'); break; } } } }
    if(!c.length&&Math.abs(falta)<Math.max(5,Math.abs(x.ant)*0.001)) c.push('arredondamento ou dia da mudança no mês (progressão, pro rata)');
    if(!c.length&&k==='2012-12') c.push('enquadramento da Lei 12.774 em 31/12/2012: a DIPROF tratou dezembro/2012 de forma própria');
    // 2013: a folha pagou a tabela da Lei 12.774 com atraso; RBC anterior com os valores de 2012 (mesmo total de nov/2012)
    if(!c.length&&k>='2013-01'&&k<='2013-10'){ const ref=dif.find(y=>y.k==='2012-11'), antNov=ref?ref.ant:(S.anteriores[0]&&S.anteriores[0].r.mensal['2012-11']);
      if(antNov&&Math.abs(antNov-x.ant)<=tol&&x.calc>x.ant) c.push('a RBC anterior manteve os valores de 2012: a folha pagou a tabela da Lei 12.774 com atraso. A calculadora usa a tabela devida (sem ficha) ou o valor pago e o padrão devido (com ficha)'); }
    // a RBC anterior é a remuneração pela tabela (cargo efetivo, função e VPNI), não a paga: prática da DIPROF em RBCs antigas
    if(!c.length&&k<='2001-12'){ const e=S.espBy[k]; if(e&&Math.abs(e.total-x.ant)<=tol&&Math.abs(e.total-x.calc)>tol) c.push('a RBC anterior usou a tabela de remuneração (cargo, função e VPNI), não o valor pago: ajuste a regra "Tabela até" em Regras de cálculo'); }
    out[k]=c.length?c.join(' + '):'';
  }
  return out;
}
function renderCmpAnterior(){
  const box=$('cmpBox'); if(!box) return;
  if(!S.res||!S.anteriores.length||!CC){ box.hidden=true; return; }
  box.hidden=false;
  const i=Math.min(S.cmpSel||0,S.anteriores.length-1), a=S.anteriores[i];
  const c=CC.comparar(S.res.linhas,S.res.gns,a.r);
  const cs=causasCmp(c.dif.slice(0,120)), resumo=Object.entries(c.dif.reduce((m,d)=>{ for(const t of (cs[d.k]||'').split(' + ').filter(Boolean)) m[t]=(m[t]||0)+1; return m; },{})).sort((x,y)=>y[1]-x[1]);
  const sel=S.anteriores.length>1?`<label class="small">Comparar com <select id="cmpSel">${S.anteriores.map((x,j)=>`<option value="${j}"${j===i?' selected':''}>${esc(x.nome)}</option>`).join('')}</select></label>`:`<p class="muted small" style="margin:0">Arquivo: ${esc(a.nome)}${a.r.fonte==='planilha'?' (planilha de trabalho)':''}</p>`;
  const ok=!c.dif.length&&!c.gnDif.length;
  $('cmpRes').innerHTML=sel+`<div class="aviso ${ok?'ok':'info'}" style="margin:10px 0"><span class="ic">${ok?'✓':'i'}</span><div>${c.iguais} de ${c.total} meses iguais${c.dif.length?`; ${c.dif.length} diferente(s)`:''}${c.gnDif.length?`; 13º diferente em ${c.gnDif.length} ano(s)`:''}.</div></div>`+
    (c.dif.length?`<div class="tw"><table><thead><tr><th class="l">Mês</th><th>RBC anterior</th><th>Calculadora</th><th>Diferença</th><th class="l">Provável causa</th></tr></thead><tbody>${c.dif.slice(0,120).map(d=>`<tr><td class="l">${mesTxt(d.k)}</td><td>${f2(d.ant)}</td><td>${f2(d.calc)}</td><td>${f2(d.d)}</td><td class="l wrap small">${cs[d.k]?esc(cs[d.k]):'<span class="tag att">sem causa identificada — confira o mês no mapa</span>'}</td></tr>`).join('')}</tbody></table></div>`:'')+
    (resumo.length?`<p class="small" style="margin:10px 0 0"><b>Resumo das causas:</b> ${resumo.map(([t,n])=>`${esc(t)} (${n} mês(es))`).join('; ')}.</p>`:'')+
    (c.gnDif.length?`<p class="small" style="margin:10px 0 0">13º: ${c.gnDif.map(g=>{ const ks=Object.keys(cs).filter(k=>k.startsWith(g.ano+'-')&&cs[k]&&!/^pro rata/.test(cs[k])).sort(), kz=cs[g.ano+'-12']?g.ano+'-12':ks.pop(), dz=kz&&cs[kz], mz=kz?MESES[+kz.slice(5,7)-1]:''; return `${g.ano} (anterior ${f2(g.ant)}, calculadora ${g.calc==null?'—':f2(g.calc)}${dz?' — provavelmente a mesma causa de '+mz+'/'+g.ano:''})`; }).join('; ')}</p>`:'');
  if($('cmpSel')) $('cmpSel').onchange=e=>{ S.cmpSel=+e.target.value; renderCmpAnterior(); };
}

// ------------------------------------------------------------ certidão para assinatura (.docx)
function brData(iso){ return iso&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.split('-').reverse().join('/'):(iso||''); }
function preencherCert(){
  const ct=S.ctc||{}, fi=S.fichaInfo||{}, an=(S.anteriores[0]&&S.anteriores[0].r.cab)||{};
  const pre={c_nome:$('nome').value||ct.nome||fi.nome||an.nome, c_matricula:ct.matricula||fi.matricula, c_nascimento:ct.nascimento, c_mae:ct.mae, c_pis:ct.pis, c_cpf:ct.cpf,
    c_inicio:brData(iniEf()), c_fim:brData(ct.exoneracao&&ct.fim&&$('fim').value===ct.fim&&ct.exoneracao>ct.fim?ct.exoneracao:($('fim').value||'')), c_referencia:ct.referencia&&/N[º°]|DATADA|, de/.test(ct.referencia)?ct.referencia:'', c_data:CC?CC.dataExtenso(new Date()):''};
  for(const [id,v] of Object.entries(pre)){ const el=$(id); if(el&&!el.dataset.editado&&v) el.value=v; }
  const op=$('c_maeOp'); if(op&&ct.filiacao) op.innerHTML=ct.filiacao.map(n=>`<option value="${esc(n)}">`).join('');
  if($('c_maeDica')) $('c_maeDica').textContent=ct.filiacao&&ct.filiacao.length>1?'A CTC traz pai e mãe na filiação: confira qual é a mãe':'';
  $('x_certGN').hidden=!(S.gnCert||[]).some(x=>x.valor>0);
}
document.querySelectorAll('#certCampos input').forEach(el=>el.addEventListener('input',()=>{ el.dataset.editado='1'; if(['c_nome','c_cpf','c_data'].includes(el.id)) renderGNCert(); }));
// assinantes lembrados neste navegador (conveniência; não é dado do servidor)
// padrão: chefe da DIPROF e secretária de Gestão de Pessoas atuais; o que o usuário digitar fica lembrado neste navegador
const ASSINA_PADRAO={c_chefe:'Renatha Diniz Campana',c_secretario:'Cleide Mara Reisen'};
for(const id of ['c_chefe','c_secretario']){ $(id).value=ASSINA_PADRAO[id]; try{ const v=localStorage.getItem('rbc_'+id); if(v) $(id).value=v; }catch(e){}
  $(id).addEventListener('change',()=>{ try{ localStorage.setItem('rbc_'+id,$(id).value); }catch(e){} }); }
async function baixarCert(){
  try{
    if(!S.res||!CC||!window.JSZip) throw new Error('calcule a RBC antes (e confira a conexão: o gerador usa a biblioteca JSZip)');
    const v=id=>$(id).value.trim();
    const blob=await CC.gerarCertidaoDocx(JSZip,{magistrado:$('cargo').value==='MAGISTRADO',nome:v('c_nome'),matricula:v('c_matricula'),nascimento:v('c_nascimento'),mae:v('c_mae'),pis:v('c_pis'),cpf:v('c_cpf'),inicio:v('c_inicio'),fim:v('c_fim'),
      referencia:v('c_referencia'),dataEmissao:v('c_data'),chefe:v('c_chefe'),secretario:v('c_secretario'),linhas:S.res.linhas.map(l=>({comp:l.comp,total:l.total})),gns:S.res.gns.map(g=>({ano:g.ano,valor:g.valor}))});
    baixar(blob,'RBC_'+(v('c_nome')||'sem_nome').split(/\s+/)[0]+'_'+iniEf().slice(0,4)+'-'+fimEf().slice(0,4)+'.docx');
    $('certMsg').textContent='Certidão gerada. Confira os campos entre colchetes e os valores antes de assinar.';
  }catch(e){ console.error(e); $('certMsg').textContent='Não foi possível gerar: '+e.message; }
}
async function baixarCertGN(){
  try{ const blob=await CC.gerarCertidaoGNDocx(JSZip,{texto:$('gnCertTxt').value||textoCertidaoGN(),dataEmissao:$('c_data').value,assinante:$('c_chefe').value,cargoAssinante:'Chefe da Divisão de Processamento de Folha de Pagamento'});
    baixar(blob,'Certidao_GN_'+($('c_nome').value||'sem_nome').split(/\s+/)[0]+'.docx'); }catch(e){ $('certMsg').textContent='Não foi possível gerar: '+e.message; }
}
$('x_cert').onclick=baixarCert; $('x_certGN').onclick=baixarCertGN;

// Limpar dados: recarrega a página do zero (nova navegação, sem o navegador restaurar os campos).
// Pede confirmação no próprio botão; mantém só os assinantes da certidão, que ficam salvos neste navegador.
document.querySelectorAll('[data-limpar]').forEach(b=>{ const txt=b.textContent; let t=null;
  b.onclick=()=>{ if(b.dataset.armado){ location.replace(location.pathname+location.search); return; }
    b.dataset.armado='1'; b.textContent='Confirmar: apagar tudo?'; clearTimeout(t);
    t=setTimeout(()=>{ delete b.dataset.armado; b.textContent=txt; },5000); }; });
window.__RBC_STATE=S; window.__RBC_IR=irPara; window.__RBC_CALC=calc; window.__RBC_CONT=contagens; // usados nos testes automatizados
// ---------------------------------------------------------------- versão: rótulo e aviso de versão mais nova
(function(){
  const v=typeof RBC_VERSAO==='object'&&RBC_VERSAO; if(!v) return;
  const fd=d=>d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4);
  const el=$('versao'); if(el) el.textContent='versão de '+fd(v.data)+' · '+v.id;
  if(!/^https?:/.test(location.protocol)) return;   // arquivo local: sem checagem
  const checar=()=>fetch('rbc_versao.json?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(n=>{
    if(!n||!n.id||n.id===v.id) return;
    $('novaVersaoTxt').textContent='de '+fd(n.data); $('novaVersao').hidden=false;
    $('novaVersaoBtn').onclick=()=>{ const u=new URL(location.href); u.searchParams.set('v',n.id); location.replace(u.toString()); };
  }).catch(()=>{});
  checar(); setInterval(checar,30*60*1000);   // na abertura e a cada 30 min (página aberta o dia todo)
})();

})();
