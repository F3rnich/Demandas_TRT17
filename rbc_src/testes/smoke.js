// Teste rápido da página (caso sintético, sem dados pessoais): node rbc_src/testes/smoke.js — abre a página, calcula um técnico 2013–2017 sem ficha, confere 3 meses contra a RRC, usa o mapa e baixa Excel, certidão e escolhas.
const path=require('path'),fs=require('fs');
const CALC=path.resolve(__dirname,'..','calc'), NM=CALC+'/node_modules';
const {chromium}=require(NM+'/playwright'); const JSZip=require(NM+'/jszip'); const XLSX=require(NM+'/xlsx');
const PAGINA=process.env.PAGINA||path.resolve(CALC,'..','..','calculadora_rbc.html');
const MAP={'jszip.min.js':'jszip/dist/jszip.min.js','xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js','pdf.min.js':'pdfjs-dist/build/pdf.min.js','pdf.worker.min.js':'pdfjs-dist/build/pdf.worker.min.js','exceljs.min.js':'exceljs/dist/exceljs.min.js'};
let falhas=0; const ok=(c,m)=>{ if(!c) falhas++; console.log((c?'OK   ':'FALHA')+' '+m); };
(async()=>{
 const b=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{}); const ctx=await b.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
 const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(String(e))); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
 await ctx.route(/cdnjs/,r=>r.fulfill({path:NM+'/'+MAP[r.request().url().split('/').pop()],contentType:'application/javascript'}));
 await ctx.route(/fonts\.(googleapis|gstatic)/,r=>r.fulfill({body:'',contentType:'text/css'}));
 await p.goto('file://'+PAGINA); await p.waitForTimeout(800);
 ok(errs.length===0,'página abre sem erro '+errs.join(' | '));
 ok(/Arraste a pasta/.test(await p.textContent('#barraSt')),'barra inicial');
 ok(await p.evaluate(()=>{const b=document.querySelector('a.btnGuia'), q=[...document.querySelectorAll('a.ajudaGuia')].map(a=>a.getAttribute('href')); return !!b&&b.getAttribute('href')==='guia_rbc.html'&&q.length===2;})&&fs.existsSync(path.resolve(CALC,'..','..','guia_rbc.html')),'botão "Como usar" e 2 atalhos "?" para o guia, e o guia existe');
 // caso sintético sem ficha: técnico 02/05/2013 a 01/03/2017, progressão A1..A4
 await p.evaluate(()=>{ const S=window.__RBC_STATE; const set=(id,v)=>{const e=document.getElementById(id); e.value=v; e.dispatchEvent(new Event('change',{bubbles:true}));};
   set('cargo','TÉCNICO JUDICIÁRIO'); set('inicio','2013-05-02'); set('fim','2017-03-01');
   S.rel.PROGRESSAO=[['2013-05-02','2014-05-01','A','1'],['2014-05-02','2015-05-01','A','2'],['2015-05-02','2016-05-01','A','3'],['2016-05-02','','A','4']].map(([ini,fim,classe,padrao])=>({ini,fim,classe,padrao,origem:'manual'}));
   S.rel.AQ.push({ini:'2013-05-02',fim:'',tipo:'ESPECIALIZACAO'}); S.rel.V1323.push({ini:'2015-01-01',fim:'2016-03-31'}); window.__RBC_CALC(); });
 await p.waitForTimeout(800);
 const r=await p.evaluate(()=>{const S=window.__RBC_STATE; const L=S.res&&S.res.linhas||[]; const g=k=>{const l=L.find(x=>x.comp===k);return l&&l.total;}; return {n:L.length,m1:g('2013-06'),m2:g('2015-01'),m3:g('2017-01'),gn:(S.res&&S.res.gns||[]).length}});
 ok(r.n===47,'47 meses calculados ('+r.n+')');
 ok(Math.abs(r.m1-4846.84)<0.02,'jun/2013 = 4.846,84 da RRC ('+r.m1+')');
 ok(Math.abs(r.m2-5906.47)<0.02,'jan/2015 com 13,23% = 5.906,47 ('+r.m2+')');
 ok(Math.abs(r.m3-7225.89)<0.02,'jan/2017 com VPI pela tabela = 7.225,89 ('+r.m3+')');
 ok(r.gn>=4,'13º calculado ('+r.gn+' anos)');
 // abre a conferência
 await p.click('#avancar').catch(()=>{}); await p.waitForTimeout(800);
 ok(await p.evaluate(()=>/Mês a mês/.test(document.body.innerText)),'conferência aberta');
 // mapa: modos e dica
 const modos=await p.$$eval('#mapaModos button',bs=>bs.map(x=>x.dataset.m));
 ok(modos.includes('contrib'),'mapa com modos: '+modos.join(','));
 const cel=await p.$$('#mapa .cel'); ok(cel.length>=50,'mapa com '+cel.length+' células');
 for(const m of modos){ await p.click(`#mapaModos button[data-m="${m}"]`); await p.waitForTimeout(150); }
 const cel2=await p.$$('#mapa .cel.ok, #mapa .cel'); await cel2[5].hover(); await p.waitForTimeout(150); ok(await p.evaluate(()=>!document.getElementById('mapaTip').hidden),'dica do mapa aparece');
 await cel2[5].click(); await p.waitForTimeout(200); ok((await p.textContent('#detalhe')).length>50,'detalhe do mês abre');
 // downloads
 const dl=async(id)=>{ const [d]=await Promise.all([p.waitForEvent('download',{timeout:20000}),p.click('#'+id)]); const f=require('os').tmpdir()+'/_'+id+path.extname(d.suggestedFilename()); await d.saveAs(f); return {f,name:d.suggestedFilename()}; };
 try{ await p.evaluate(()=>{document.getElementById('x_rbc').disabled=false;}); const x=await dl('x_rbc'); const wb=XLSX.readFile(x.f); ok(wb.SheetNames.includes('RBC'),'Excel baixado ('+x.name+'): abas '+wb.SheetNames.join(', ')); }catch(e){ ok(false,'Excel: '+e.message); }
 try{ await p.evaluate(()=>{const s=(id,v)=>{const e=document.getElementById(id); if(e){e.value=v; e.dispatchEvent(new Event('input',{bubbles:true}));}}; s('c_nome','SERVIDOR TESTE'); s('c_matricula','0000'); });
   const c=await dl('x_cert'); const z=await JSZip.loadAsync(fs.readFileSync(c.f)); const xml=await z.file('word/document.xml').async('string'); ok(/SERVIDOR TESTE/.test(xml)&&/4\.846,84/.test(xml),'certidão .docx baixada com nome e valores ('+c.name+')'); }catch(e){ ok(false,'certidão: '+e.message); }
 try{ const s=await dl('x_dec'); const j=JSON.parse(fs.readFileSync(s.f,'utf8')); ok(j&&typeof j==='object','escolhas salvas (JSON) ('+s.name+')'); }catch(e){ ok(false,'salvar escolhas: '+e.message); }
 // tema escuro e tela estreita
 await p.setViewportSize({width:800,height:900}); await p.waitForTimeout(200); ok(await p.evaluate(()=>document.documentElement.scrollWidth<=820),'sem rolagem horizontal em 800 px');
 ok(errs.length===0,'nenhum erro de JavaScript durante o uso '+errs.join(' | '));
 { const g=fs.readFileSync(path.resolve(CALC,'..','..','guia_rbc.html'),'utf8'); const hs=await p.$$eval('a.ajudaGuia',as=>as.map(a=>a.getAttribute('href').split('#')[1])); ok(hs.length===2&&hs.every(h=>g.includes('id="'+h+'"')),'atalhos "?" apontam para seções que existem no guia ('+hs.join(', ')+')'); }
 // ---- versão: rótulo e aviso de versão mais nova (página servida por http)
 { const http=require('http'), raiz=path.resolve(CALC,'..','..');
   const srv=http.createServer((q,r)=>{ const f=path.join(raiz,decodeURIComponent(q.url.split('?')[0])); if(!f.startsWith(raiz)||!fs.existsSync(f)){r.writeHead(404);return r.end();} r.writeHead(200,{'content-type':/\.json$/.test(f)?'application/json':'text/html; charset=utf-8'}); fs.createReadStream(f).pipe(r); }).listen(0);
   const porta=srv.address().port, v=JSON.parse(fs.readFileSync(path.join(raiz,'rbc_versao.json'),'utf8'));
   const p2=await ctx.newPage(); await p2.goto(`http://127.0.0.1:${porta}/calculadora_rbc.html`); await p2.waitForTimeout(800);
   ok((await p2.textContent('#versao')).includes(v.id),'rótulo de versão: '+(await p2.textContent('#versao')));
   ok(await p2.evaluate(()=>document.getElementById('novaVersao').hidden),'sem aviso quando a versão é a mesma');
   await p2.route(/rbc_versao\.json/,r=>r.fulfill({body:JSON.stringify({id:'ffffffff',data:'2099-01-01'}),contentType:'application/json'}));
   await p2.reload(); await p2.waitForTimeout(800);
   ok(!(await p2.evaluate(()=>document.getElementById('novaVersao').hidden)),'aviso de versão mais nova aparece');
   await p2.close(); srv.close(); }
 // ---- leitura de ficha: planilha longa sintética (analista A-1, jan–jun/2012), pela entrada única
 { const rows=[]; const lan=(ano,mes,cod,desc,nat,v)=>rows.push({'Ano':ano,'Mês':mes,'Tipo':0,'Código Rubrica':cod,'Descrição Rubrica':desc,'Tipo Rubrica':nat,'Sequencial Rubrica':0,'Valor Rubrica':v});
   for(let m=1;m<=6;m++){ lan(2012,m,'1','VENCIMENTO LEI 11416/06','R',4367.68); lan(2012,m,'2','GRAT.ATIV.JUDIC. LEI 11416/06','R',2183.84); lan(2012,m,'3','VANTAGEM PECUNIÁRIA LEI 10698/03','R',59.87); lan(2012,m,'4','AUXILIO-ALIMENTACAO','R',710); lan(2012,m,'5','PREVIDENCIA SOCIAL','D',727.25); }
   const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Ficha'); const fx=require('os').tmpdir()+'/ficha_sintetica.xlsx'; XLSX.writeFile(wb,fx);
   const p3=await ctx.newPage(); const e3=[]; p3.on('pageerror',e=>e3.push(String(e)));
   await p3.goto('file://'+PAGINA); await p3.waitForTimeout(500); await p3.setInputFiles('#fileTudo',[fx]);
   await p3.waitForFunction(()=>/ignorado/.test(document.getElementById('tudoSt').textContent),null,{timeout:60000}); await p3.waitForTimeout(800);
   const q=await p3.evaluate(()=>{const S=window.__RBC_STATE; const L=(S.res&&S.res.linhas)||[]; return {cargo:document.getElementById('cargo').value,n:L.length,t:L.map(l=>l.total),dif:L.map(l=>l.dif),ali:!!(S.res&&S.res.linhas.every(l=>!('AUXALIM' in (l.v||{}))))};});
   ok(/ANALISTA/.test(q.cargo),'ficha sintética: cargo deduzido = '+q.cargo);
   ok(q.n===6&&q.t.every(x=>Math.abs(x-6611.39)<0.02),'ficha sintética: 6 meses de R$ 6.611,39 ('+q.t.join(', ')+')');
   ok(q.dif.every(x=>Math.abs(x||0)<0.02),'ficha sintética: contribuição descontada confere');
   ok(e3.length===0,'ficha sintética sem erro de JavaScript '+e3.join(' | '));
   await p3.close(); }
 // ---- ingresso deduzido da ficha: exercício em 18/01/2012, janeiro pago por 13/30
 { const rows=[]; const lan=(ano,mes,cod,desc,nat,v)=>rows.push({'Ano':ano,'Mês':mes,'Tipo':0,'Código Rubrica':cod,'Descrição Rubrica':desc,'Tipo Rubrica':nat,'Sequencial Rubrica':0,'Valor Rubrica':v});
   for(let m=1;m<=4;m++){ const f=m===1?13/30:1, r2=x=>Math.round(x*f*100)/100; lan(2012,m,'1','VENCIMENTO LEI 11416/06','R',r2(4367.68)); lan(2012,m,'2','GRAT.ATIV.JUDIC. LEI 11416/06','R',r2(2183.84)); lan(2012,m,'3','VANTAGEM PECUNIÁRIA LEI 10698/03','R',r2(59.87)); lan(2012,m,'5','PREVIDENCIA SOCIAL','D',r2(727.25)); }
   const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Ficha'); const fx=require('os').tmpdir()+'/ficha_ingresso.xlsx'; XLSX.writeFile(wb,fx);
   const p4=await ctx.newPage(); const e4=[]; p4.on('pageerror',e=>e4.push(String(e)));
   await p4.goto('file://'+PAGINA); await p4.waitForTimeout(500); await p4.setInputFiles('#fileTudo',[fx]);
   await p4.waitForFunction(()=>/ignorado/.test(document.getElementById('tudoSt').textContent),null,{timeout:60000}); await p4.waitForTimeout(800);
   const q=await p4.evaluate(()=>{const S=window.__RBC_STATE; const L=S.res.linhas; return {auto:S.iniAuto, jan:L[0].total, n:L.length, aviso:/Ingresso deduzido da ficha/.test(document.body.innerText)};});
   ok(q.auto==='2012-01-18','ingresso deduzido da ficha = 18/01/2012 ('+q.auto+')');
   ok(Math.abs(q.jan-2864.94)<0.03&&q.n===4,'jan/2012 proporcional = 2.864,94 ('+q.jan+')');
   ok(q.aviso,'aviso do ingresso deduzido na conferência');
   ok(e4.length===0,'ingresso deduzido sem erro de JavaScript '+e4.join(' | '));
   await p4.close(); }
 // ---- mês só com férias adiantadas no fim da ficha (dez/2026 paga férias com competência jan/2027): fora da RBC e da conferência
 { const pss=x=>require(CALC+'/rbc_core.js').pssDevida(x,'2026-10',false), VB=6884.20, GAJ=9637.88;
   const rows=[]; const lan=(ano,mes,cod,desc,nat,v)=>rows.push({'Ano':ano,'Mês':mes,'Tipo':0,'Código Rubrica':cod,'Descrição Rubrica':desc,'Tipo Rubrica':nat,'Sequencial Rubrica':0,'Valor Rubrica':v});
   for(let m=8;m<=12;m++){ lan(2026,m,'1','VENCIMENTO LEI 11416/06','R',VB); lan(2026,m,'2','GRAT.ATIV.JUDIC. LEI 11416/06','R',GAJ); lan(2026,m,'5','PREVIDENCIA SOCIAL','D',pss(VB+GAJ)); }
   lan(2026,10,'8','SUBSTITUICAO DE FUNCAO','R',1500); lan(2027,1,'9','ADICIONAL DE FERIAS 1/3','R',5507.36);
   const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Ficha'); const fx=require('os').tmpdir()+'/ficha_ferias.xlsx'; XLSX.writeFile(wb,fx);
   const p5=await ctx.newPage(); const e5=[]; p5.on('pageerror',e=>e5.push(String(e)));
   await p5.goto('file://'+PAGINA); await p5.waitForTimeout(500); await p5.setInputFiles('#fileTudo',[fx]);
   await p5.waitForFunction(()=>/ignorado/.test(document.getElementById('tudoSt').textContent),null,{timeout:60000}); await p5.waitForTimeout(800);
   const ler=()=>p5.evaluate(()=>{const S=window.__RBC_STATE, R=S.res; return {ult:R.linhas[R.linhas.length-1].comp, dif:R.resumo.dif, gn:R.gns.map(g=>g.ano).join(), a27:(R.porAno.find(a=>a.ano==='2027')||{conferir:false}).conferir, cmp:S.cmp.filter(m=>m.itens.length&&m.comp>'2026-08').map(m=>m.comp).join(), aviso:(document.getElementById('cobertura').textContent.match(/só com lançamento avulso[^.]*\.[^.]*\.[^.]*/)||[''])[0]};});
   const q=await ler();
   ok(q.ult==='2026-12'&&q.gn==='2026','férias adiantadas: RBC termina em dez/2026, sem 13º de 2027 ('+q.ult+'; '+q.gn+')');
   ok(Math.abs(q.dif)<0.05&&!q.cmp,'férias adiantadas: sem diferença de contribuição nem de remuneração ('+q.dif+'; '+q.cmp+')');
   ok(/última folha/.test(q.aviso),'férias adiantadas: aviso na conferência');
   const sb=await p5.evaluate(()=>{const S=window.__RBC_STATE, m=S.cmp.find(x=>x.comp==='2026-10'), l=S.res.linhas.find(x=>x.comp==='2026-10'); return {fora:m.fora.map(i=>i.cat+i.dif).join(), rbc:l.total, pago:l.bruto.SUBST, txt:/Fora da base do PSS, não conta como diferença/.test(document.body.textContent)};});
   ok(sb.fora==='SUBST1500'&&sb.pago===1500&&Math.abs(sb.rbc-VB-GAJ)<0.02&&sb.txt,'substituição depois de nov/1998: fora da RBC e não conta como diferença ('+JSON.stringify(sb)+')');
   { const RB=require(CALC+'/rbc_core.js'); const rs=[]; for(const [a,m] of [[1998,10],[1998,11],[1998,12],[1999,1]]) for(const [c,d,v] of [['1','VENCIMENTO',500],['8','SUBSTITUICAO DE FUNCAO',100]]) rs.push({ano:a,mes:m,comp:a+'-'+String(m).padStart(2,'0'),fonte:'planilha',folha:'N',tipoFolha:0,cod:c,desc:d,seq:0,v});
     const t=RB.calcular(rs,{inicio:'1998-10-01',fim:'1999-01-31',regras:{ajuste1198Ate:''}}).linhas.map(l=>l.total).join(); ok(t==='600,600,500,500','substituição na base até nov/1998, fora desde dez/1998 ('+t+')'); }
   await p5.evaluate(()=>{const e=document.getElementById('fim'); e.value='2027-01-31'; e.dispatchEvent(new Event('change',{bubbles:true}));}); await p5.waitForTimeout(500);
   const q2=await ler(); ok(q2.ult==='2027-01'&&!q2.a27&&Math.abs(q2.dif)<0.05&&!q2.cmp&&/ajuste a data/.test(await p5.textContent('#cobertura')),'desligamento informado em jan/2027: mês fica na RBC, sem acusar diferença, com aviso');
   ok(e5.length===0,'férias adiantadas sem erro de JavaScript '+e5.join(' | ')); await p5.close(); }
 // ---- quintos antes de 1997 (dados sintéticos): CTC reconhece 1/5, a ficha paga só depois como exercício anterior; rescisão na folha seguinte
 { const rows=[]; const lan=(ano,mes,cod,desc,v)=>rows.push({'Ano':ano,'Mês':mes,'Tipo':0,'Código Rubrica':cod,'Descrição Rubrica':desc,'Tipo Rubrica':'R','Sequencial Rubrica':0,'Valor Rubrica':v});
   const B=[['1','VENCIMENTO',316.98],['2','DIFERENCA LEIS 8622/8627',91.48],['3','GRAT. EXTRAORDINARIA',694.38],['4','REPRESENTACAO DE GABINETE',281.45]];
   for(let m=4;m<=9;m++) for(const [c,d,v] of B) lan(1995,m,c,d,v);
   for(const [c,d,v] of B) lan(1995,11,c,d,Math.round(v/30*12*100)/100);   // desligamento em 12/10/1995, pago na folha de novembro
   lan(1997,5,'5','DESP. EX. ANTERIOR DECIMOS',150);
   const monta=(arq,rs)=>{ const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rs),'Ficha'); const fx=require('os').tmpdir()+'/'+arq; XLSX.writeFile(wb,fx); return fx; };
   const roda=async fx=>{ const p=await ctx.newPage(); const er=[]; p.on('pageerror',e=>er.push(String(e)));
     await p.goto('file://'+PAGINA); await p.waitForTimeout(500); await p.setInputFiles('#fileTudo',[fx]);
     await p.waitForFunction(()=>/ignorado/.test(document.getElementById('tudoSt').textContent),null,{timeout:60000}); await p.waitForTimeout(500);
     await p.evaluate(()=>{const S=window.__RBC_STATE; S.rel.PROGRESSAO=[{ini:'1995-04-01',fim:'',classe:'B',padrao:'II',origem:'relatorioOk',fonte:'CTC'}]; S.rel.VPNI=[{cod:'FC-03',tipo:'QUINTOS',natureza:'ADMINISTRATIVA',ini:'1995-08-01',fim:'',fonte:'CTC'}];
       document.getElementById('cargo').value='ANALISTA JUDICIÁRIO'; document.getElementById('inicio').value='1995-04-01'; const e=document.getElementById('fim'); e.value='1995-10-12'; e.dispatchEvent(new Event('change',{bubbles:true}));}); await p.waitForTimeout(500);
     const q=await p.evaluate(()=>{const S=window.__RBC_STATE; return {v:S.res.linhas.map(l=>l.comp.slice(5)+':'+(l.v.VPNI||0)).join(' '), fc:S.res.linhas[S.res.linhas.length-1].v.FC, ult:S.res.linhas[S.res.linhas.length-1].comp, txt:document.getElementById('cobertura').textContent};});
     await p.close(); return Object.assign(q,{er}); };
   const q=await roda(monta('ficha_quintos.xlsx',rows));
   ok(q.v==='04:0 05:0 06:0 07:0 08:63.03 09:63.03 10:24.4','quintos de 1995 pela função paga na época, 1/5 de 315,17 ('+q.v+')');
   ok(q.ult==='1995-10'&&Math.abs(q.fc-126.07)<0.03&&/entrou na RBC como out\/1995/.test(q.txt),'rescisão paga na folha seguinte entra no mês do desligamento ('+q.fc+')');
   ok(/VPNI reconhecida na CTC/.test(q.txt)&&!/só com lançamento avulso/.test(q.txt),'aviso da VPNI da CTC, sem aviso de lançamento avulso posterior ao desligamento');
   const z=await roda(monta('ficha_quintos2.xlsx',rows.filter(r=>r['Código Rubrica']!=='5')));
   ok(!/:[1-9]/.test(z.v),'quintos da CTC sem pagamento posterior não entram na RBC ('+z.v+')');
   ok(q.er.length+z.er.length===0,'quintos sem erro de JavaScript '+q.er.concat(z.er).join(' | ')); }
 // ---- AQ com atrasado no mesmo lançamento e padrão da CTC diferente do pago (dados sintéticos, valores de tabela)
 { const roda=async (arq,lancs,rel,ini,fim)=>{ const rows=lancs.map(([ano,mes,cod,desc,v,seq])=>({'Ano':ano,'Mês':mes,'Tipo':0,'Código Rubrica':cod,'Descrição Rubrica':desc,'Tipo Rubrica':'R','Sequencial Rubrica':seq||0,'Valor Rubrica':v}));
     const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Ficha'); const fx=require('os').tmpdir()+'/'+arq; XLSX.writeFile(wb,fx);
     const p=await ctx.newPage(); const er=[]; p.on('pageerror',e=>er.push(String(e))); p.on('console',m=>{ if(m.type()==='error'&&/TypeError/.test(m.text())) er.push(m.text()); });
     await p.goto('file://'+PAGINA); await p.waitForTimeout(500); await p.setInputFiles('#fileTudo',[fx]);
     await p.waitForFunction(()=>/ignorado/.test(document.getElementById('tudoSt').textContent),null,{timeout:60000}); await p.waitForTimeout(500);
     await p.evaluate(([rel,ini,fim])=>{const S=window.__RBC_STATE; Object.assign(S.rel,rel); document.getElementById('cargo').value='ANALISTA JUDICIÁRIO'; document.getElementById('inicio').value=ini; const e=document.getElementById('fim'); e.value=fim; e.dispatchEvent(new Event('change',{bubbles:true}));},[rel,ini,fim]); await p.waitForTimeout(500);
     const q=await p.evaluate(()=>{const S=window.__RBC_STATE; return {l:S.res.linhas.map(l=>Object.assign({k:l.comp.slice(5),aj:(l.ajustes||[]).join(),esp:!!S.espBy[l.comp]},l.v)), or:S.rel.PROGRESSAO.map(r=>r.origem+(r.refFicha?' '+r.refFicha:'')).join()};}); await p.close(); return Object.assign(q,{er}); };
   const A=[]; for(let m=1;m<=6;m++) A.push([2010,m,'1','VENCIMENTO LEI 11416/06',4367.68],[2010,m,'2','GRAT.ATIV.JUDIC. LEI 11416/06',2183.84],[2010,m,'3','VANTAGEM PECUNIÁRIA LEI 10698/03',59.87]);
   const aq=(m,v)=>A.push([2010,m,'360','ADIC.QUALIF. POS GRAD.  LEI 11416/06',v,1]); aq(2,538.92); aq(3,327.58); aq(4,347.23); aq(5,327.58); aq(6,327.58);
   const a=await roda('ficha_aq.xlsx',A,{PROGRESSAO:[{ini:'2010-01-01',fim:'',classe:'A',padrao:'1',origem:'relatorioOk',fonte:'CTC'}]},'2010-01-01','2010-06-30'), va=a.l.map(x=>x.AQ||0).join(' ');
   ok(va==='211.34 327.58 327.58 327.58 327.58 327.58','AQ de 7,5%: atrasado vai ao mês anterior, acerto não infla o mês ('+va+')');
   const B=[]; for(let m=7;m<=10;m++) B.push([2000,m,'800','VENCIMENTO - LEI 9.421/96',528.97],[2000,m,'801','ADICIONAL PADRAO JUDICIARIO',581.86],[2000,m,'802','GRATIFICACAO ATIV. JUDICIARIA',1057.94]);
   const b=await roda('ficha_padrao.xlsx',B,{PROGRESSAO:[{ini:'2000-07-01',fim:'',classe:'B',padrao:'31',origem:'relatorio',fonte:'CTC'}]},'2000-07-01','2000-10-31');
   ok(b.l.every(x=>x.esp&&Math.abs(x.VB-562.73)<0.02&&/acima do padrão da CTC/.test(x.aj))&&/^relatorioDif/.test(b.or),'padrão da CTC (classe trocada, 31 é da classe C) prevalece sobre o pago, com aviso ('+b.l.map(x=>x.VB).join(' ')+'; '+b.or+')');
   ok(a.er.length+b.er.length===0,'AQ e padrão da CTC sem erro de JavaScript '+a.er.concat(b.er).join(' | ')); }
 // ---- relatórios de substituição (leiautes sintéticos): códigos variados, coluna de portaria antes das datas, dois arquivos somados
 { const RR=require(CALC+'/relatorios.js'); const pg=ls=>[{items:ls.flatMap((l,i)=>l.map(([str,x])=>({str,x,y:20+i*12,w:str.length*5})))}];
   const j=r=>r.map(x=>[x.cod,x.ini,x.fim].join(' ')).join('; ');
   const a=RR.parseSubstituicoes(pg([[['RELATÓRIO DE SUBSTITUIÇÕES',50]],[['Data de Exercício: 10/02/2020',50]],[['Função',50],['Publicação',150],['Início',250],['Término',330]],[['FC 5',50],['01/03/2025',150],['10/03/2025',250],['19/03/2025',330]],[['CJ-3',50],['02/04/2025',150],['07/04/2025',250],['11/04/2025',330]]]));
   ok(j(a)==='FC-05 2025-03-10 2025-03-19; CJ-03 2025-04-07 2025-04-11','substituição em colunas: '+j(a));
   const c=RR.parseSubstituicoes(pg([[['Substituições',50]],[['Função: FC05 CHEFE DE SEÇÃO',50]],[['03/02/2026 a 12/02/2026',50]],[['16/02/2026 a 20/02/2026',50]],[['Emitido em 29/12/2026',50]]]));
   ok(j(c)==='FC-05 2026-02-03 2026-02-12; FC-05 2026-02-16 2026-02-20','substituição agrupada por função: '+j(c));
   const p6=await ctx.newPage(); const e6=[]; p6.on('pageerror',e=>e6.push(String(e))); await p6.goto('file://'+PAGINA); await p6.waitForTimeout(500);
   const csv=(n,l)=>({name:n,mimeType:'text/csv',buffer:Buffer.from('Função substituída;Início;Fim\n'+l)});
   await p6.setInputFiles('#fileRel',[csv('subst1.csv','FC-05;10/03/2025;19/03/2025'),csv('subst2.csv','FC-05;07/04/2025;11/04/2025')]); await p6.waitForTimeout(1200);
   const n=await p6.evaluate(()=>window.__RBC_STATE.rel.SUBSTITUICOES.length); ok(n===2,'dois relatórios de substituição se somam ('+n+' linhas)');
   await p6.setInputFiles('#fileRel',[csv('subst2.csv','FC-05;07/04/2025;14/04/2025')]); await p6.waitForTimeout(800);
   const n2=await p6.evaluate(()=>window.__RBC_STATE.rel.SUBSTITUICOES.map(r=>r.fim).join()); ok(n2==='2025-03-19,2025-04-14','arquivo reenviado troca só as próprias linhas ('+n2+')');
   ok(e6.length===0,'substituições sem erro de JavaScript '+e6.join(' | ')); await p6.close(); }
 await b.close();
 process.exitCode=falhas?1:0;
})();
