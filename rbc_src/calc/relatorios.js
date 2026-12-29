/* Leitura dos relatórios do RH (PDF com texto) — TRT-17 / DIPROF
 * Entrada: páginas no formato [{items:[{str,x,y,w}]}] (pdf.js). Saída: registros para a tabela esperada.
 */
(function (root) {
  'use strict';
  const DT = /(\d{2})\/(\d{2})\/(\d{4})/g;
  const isoBR = s => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
  const datas = s => [...s.matchAll(DT)].map(m => `${m[3]}-${m[2]}-${m[1]}`).filter(d => d > '1902');

  // PDFs do SEI/SGP com fonte embutida sem tabela de caracteres: o texto sai com os códigos deslocados (código + 29 = letra:
  // "6(59,'25" = "SERVIDOR"; dígitos e espaço viram caracteres de controle). Há ainda uma segunda fonte (Calibri, por número
  // de glifo, acima de U+0100) nas tabelas de funções. Cada trecho só é traduzido quando a tradução fica mais legível
  // (mais vogais) ou quando traz caracteres de controle, que nunca aparecem em texto normal.
  const ACC = { '®': 'Ã', 'd': 'Ç', 'Ð': 'Ó', 'Ì': 'Í', 'É': 'Á', 'È': 'Ê', '¯': 'Õ', 'm': 'ã', 'p': 'é', '}': 'õ', 'i': 'á', 't': 'í', 'y': 'ó', 'k': 'â', 'o': 'ç', 'r': 'ê', '²': '–', 'j': 'à', '~': 'ú', 'u': 'ô' };
  const GLI = { 0x102: 'a', 0x104: 'á', 0x106: 'ã', 0x10F: 'b', 0x110: 'c', 0x11A: 'd', 0x11E: 'e', 0x128: 'f', 0x15A: 'h', 0x15D: 'i', 0x16F: 'l', 0x176: 'n', 0x17D: 'o', 0x18C: 'r', 0x190: 's', 0x19A: 't', 0x1B5: 'u', 0x1C0: 'v', 0x36C: '/', 0x372: '-' };
  const GLI_ASC = { '\u0004': 'A', '\u0012': 'C', '\u0018': 'D', '^': 'S', 'd': 'T', ':': 'J', '&': 'F' };
  const vog = s => (s.match(/[aeiouáéíóúãõâêôçAEIOUÁÉÍÓÚÃÕÂÊÔÇ]/g) || []).length;
  const calibri = s => [...s].map(c => { const k = c.codePointAt(0); if (k >= 0x3EC && k <= 0x3F5) return String(k - 0x3EC); if (k === 3) return ' '; if (GLI[k]) return GLI[k]; return GLI_ASC[c] || c; }).join('');
  function traduzirTrecho(s) {
    if (/[\u0100-\u03ff]/.test(s)) return calibri(s);
    const ctl = /[\u0003-\u001f]/.test(s);
    const d = [...s].map(c => { if (ACC[c]) return ACC[c]; const k = c.charCodeAt(0); return k >= 3 && k <= 0x61 && k !== 0x20 ? String.fromCharCode(k + 29) : c; }).join('');
    return ctl || vog(d) >= vog(s) + Math.max(2, Math.ceil(s.replace(/\s/g, '').length * 0.25)) ? d : s;
  }
  // traduz as páginas em lugar, só quando o documento tem o padrão (muitos trechos com caracteres de controle)
  function decodificarFonte(pages) {
    const its = pages.flatMap(p => p.items || []);
    const n = its.filter(i => /[\u0003-\u001f]/.test(i.str || '')).length;
    if (n < 5 || n < its.length * 0.1) return false;
    // linha com algum trecho da segunda fonte: a linha inteira está nela (inclusive maiúsculas soltas como "!" = A)
    for (const pg of pages) {
      const ls = [];
      for (const it of (pg.items || []).filter(i => i.str).sort((a, b) => a.y - b.y)) { const l = ls[ls.length - 1]; if (l && Math.abs(l.y - it.y) <= 2.5) l.push(it); else ls.push([it]); }
      for (const l of ls) { const cal = l.some(i => /[\u0100-\u03ff]/.test(i.str)); for (const i of l) i.str = cal ? calibri(i.str) : traduzirTrecho(i.str); }
    }
    return true;
  }

  function linhas(pages) {
    const out = [];
    for (const pg of pages) {
      const its = pg.items.filter(i => i.str && i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
      const ls = [];
      for (const it of its) { const l = ls[ls.length - 1]; if (l && Math.abs(l.y - it.y) <= 2.5) l.t.push(it); else ls.push({ y: it.y, t: [it] }); }
      for (const l of ls) out.push(l.t.sort((a, b) => a.x - b.x).map(i => i.str.trim()).join(' ').replace(/\s+/g, ' ').normalize('NFC'));
    }
    return out;
  }
  const textoDe = pages => linhas(pages).join('\n');

  // identifica o tipo de relatório pelo cabeçalho
  function tipoRelatorio(pages) {
    const t = textoDe(pages).toUpperCase();
    const tf = t.replace(/\s+/g, ' ');
    { const mc = /(CERTID[ÃA]O|DECLARA[ÇC][ÃA]O)( COMPLEMENTAR)?( DE| À| A)?( CERTID[ÃA]O DE)? (TEMPO DE CONTRIBUI|TEMPO DE SERVI)/.exec(tf), mr = /RELA[ÇC][ÃA]O DAS BASES/.exec(tf);
      if (mc && (!mr || mc.index < mr.index)) return 'CTC'; }
    if (/COMISS[ÃA]O/.test(t) && /DISPENSA/.test(t)) return /SUBSTITU/.test(t) ? 'SUBSTITUICOES' : 'FUNCOES';
    if (/SUBSTITU/.test(t)) return 'SUBSTITUICOES';
    if (/INCORPORA/.test(t)) return 'VPNI';
    if (/ANU[ÊE]NIO|PERCENTUAL ACUMULADO/.test(t)) return 'ATS';
    if (/QUALIFICA|T[ÍI]TULO/.test(t)) return 'AQ';
    if (/REFER[ÊE]NCIA|PADR[ÃA]O|CLASSE/.test(t)) return 'PROGRESSAO';
    return null;
  }

  function parseFuncoes(pages) {
    const out = [];
    for (const l of linhas(pages)) {
      const mc = /\b((?:FC|CJ|DAS)-\d+)\b/.exec(l); const ds = datas(l);
      if (!mc || !ds.length) continue;
      // nome: texto após o código até o primeiro número (nº de vaga, datas); o relatório repete "nome" e "nome atual"
      const meio = l.slice(mc.index + mc[1].length).split(/\s\d/)[0].trim();
      const pal = meio.split(' '), h = Math.floor(pal.length / 2);
      const nome = pal.length % 2 === 0 && pal.slice(0, h).join(' ') === pal.slice(h).join(' ') ? pal.slice(0, h).join(' ') : meio;
      out.push({ cod: mc[1], nome, ini: ds[0], fim: ds[1] || null });
    }
    return out;
  }
  // código de função como escrito nos relatórios ("FC05", "FC 5", "FC-5", "CJ-3") no padrão da tabela ("FC-05", "CJ-03")
  const RXCOD = /\b(FC|CJ|DAS)\s*[-–.]?\s*(\d{1,2})\b/i;
  function codFuncao(t) { const m = RXCOD.exec(String(t || '')); return m ? m[1].toUpperCase() + '-' + m[2].padStart(2, '0') : ''; }
  // Substituições em PDF. Feito sem relatório real (só com leiautes sintéticos), por isso não supõe um formato: cada linha com
  // data é um período; início e fim saem das colunas do cabeçalho ou, sem ele, do primeiro par de datas em ordem; o código vem
  // da própria linha, de linha vizinha sem data (texto quebrado na célula) ou do último título de função acima. Sem código, a
  // linha entra assim mesmo, para o usuário completar.
  function parseSubstituicoes(pages) {
    const L = linhasItens(pages), txt = L.map(l => l.map(t => t.s).join(' ').normalize('NFC')), out = [];
    const temDt = i => i >= 0 && i < L.length && temData(L[i]);
    const rot = t => /\bIN[IÍ]CIO\b|\bINICIAL\b|DESIGNA/i.test(t) ? 'ini' : /\bFIM\b|\bFINAL\b|T[EÉ]RMINO|DISPENSA/i.test(t) ? 'fim' : null;
    let col = null, titulo = '';
    for (let i = 0; i < L.length; i++) {
      if (!temDt(i)) {
        const c = {}; for (const t of tokens(L[i])) { const r = rot(t.s); if (r && c[r] == null) c[r] = t.c; }
        if (c.ini != null && c.fim != null) { col = c; titulo = ''; continue; }
        if (codFuncao(txt[i]) && !(temDt(i - 1) && temDt(i + 1))) titulo = codFuncao(txt[i]);
        continue;
      }
      // linhas de identificação e de emissão ("Data de Exercício: …", "Emitido em …") não são períodos
      if (/EMITID|EMISS[ÃA]O|IMPRESS|DATA (DE |DA )?(EXERC|POSSE|NASC)|P[ÁA]GINA/i.test(txt[i])) continue;
      const ds = []; for (const t of tokens(L[i])) { const m = /\d{1,2}\/\d{1,2}\/\d{4}/g; let x; while ((x = m.exec(t.s))) ds.push({ d: isoBR(x[0]), c: t.c }); }
      let ini = null, fim = null;
      if (col) {
        const perto = k => ds.filter(x => Math.abs(x.c - col[k]) < Math.abs(x.c - col[k === 'ini' ? 'fim' : 'ini'])).sort((a, b) => Math.abs(a.c - col[k]) - Math.abs(b.c - col[k]))[0];
        const a = perto('ini'), b = perto('fim'); if (a && b && a.d <= b.d) { ini = a.d; fim = b.d; }
      }
      if (!ini) for (let j = 0; j + 1 < ds.length; j++) if (ds[j].d <= ds[j + 1].d) { ini = ds[j].d; fim = ds[j + 1].d; break; }
      if (!ini) { if (!ds.length) continue; ini = fim = ds[0].d; }   // uma data só: um dia, para não virar período sem fim
      let cod = codFuncao(txt[i]);
      if (!cod) for (const j of [i + 1, i - 1]) if (!cod && !temDt(j) && j >= 0 && j < L.length && Math.abs((L[j][0] || {}).y - L[i][0].y) <= 14) cod = codFuncao(txt[j]);
      out.push({ cod: cod || titulo, ini, fim, umaData: ds.length < 2 });
    }
    return out;
  }
  function parseVPNI(pages) {
    const out = [];
    for (const l of linhas(pages)) {
      const mc = /\b((?:FC|CJ|DAS)-\d+)\b/.exec(l); const ds = datas(l);
      if (!mc || ds.length < 2 || !/INCORPORA/i.test(l)) continue;
      const iDt = l.lastIndexOf(mc[1]);
      const depois = datas(l.slice(iDt));
      out.push({ cod: mc[1], tipo: /QUINT/i.test(l) ? 'QUINTOS' : 'DECIMOS', natureza: /JUDICIAL/i.test(l) ? 'JUDICIAL' : 'ADMINISTRATIVA',
        ini: depois[0] || ds[ds.length - 1], fim: depois[1] || null, perda: /\bSim\s*$/i.test(l) });
    }
    return out.filter(v => !v.perda);
  }
  function parseATS(pages) {
    const out = [];
    for (const l of linhas(pages)) {
      if (!/ANU[ÊE]NIO|QUINQU|TRIÊNIO/i.test(l)) continue;
      const ds = datas(l); const conc = ds[ds.length - 1];
      const mm = /(\d+(?:,\d+)?)\s+(?:ANU[ÊE]NIO|QUINQU\S*|TRI[ÊE]NIO)\s+(\d+(?:,\d+)?)/i.exec(l);
      if (!conc || !mm) continue;
      out.push({ ini: conc, pct: +mm[2].replace(',', '.'), concedido: +mm[1].replace(',', '.') });
    }
    return out.sort((a, b) => a.ini < b.ini ? -1 : 1);
  }
  // progressão com texto: as colunas são identificadas pelo cabeçalho (posição x), porque o relatório traz várias datas
  // por linha (mudança, fim, publicação e alteração do ato). Formatos vistos:
  //  - "Dt. Mudança | Data Fim | Nº Ato Public. | Dt. Ato Public. | Nº do Ato Alteração | Dt. Ato Alteração | Nº de Protocolo | Classe | Padrão | Tipo | Situação"
  //  - "Data da Alteração | Data Fim Alteração | Data da Revogação | Classe | Padrão | Nível da Referência | Tipo do Documento | Nº Documento | Data Documento"
  function linhasItens(pages) {
    const out = [];
    for (const pg of pages) {
      const its = pg.items.filter(i => i.str && i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
      const ls = [];
      for (const it of its) { const l = ls[ls.length - 1]; if (l && Math.abs(l.y - it.y) <= 2.5) l.t.push(it); else ls.push({ y: it.y, t: [it] }); }
      for (const l of ls) { l.t.sort((a, b) => a.x - b.x); out.push(l.t.map(i => ({ s: i.str.trim(), y: i.y, x: i.x, c: i.x + (i.w || i.str.length * 4) / 2 }))); }
    }
    return out;
  }
  const DT1 = /^\d{1,2}\/\d{1,2}\/\d{4}$/;
  function colunaDe(txt) {
    const t = txt.toUpperCase();
    if (/REVOGA/.test(t)) return 'revog';
    if (/FIM/.test(t)) return 'fim';
    if (/\bATO\b|PROTOCOLO|PUBLIC|DOCUMENTO|N[ºO°]\.?\s/.test(t)) return 'outro';
    if (/MUDAN|ALTERA|IN[IÍ]CIO|VIG[EÊ]NCIA/.test(t)) return 'ini';
    if (/^CLASSE/.test(t)) return 'classe';
    if (/PADR/.test(t)) return 'padrao';
    if (/N[IÍ]VEL/.test(t)) return 'nivel';
    if (/^TIPO/.test(t)) return 'tipo';
    if (/SITUA|^EFEITO$/.test(t)) return 'situacao';   // "Efeito: Sem efeito" (Níveis Salariais do SGRH)
    return 'outro';
  }
  // divide um item de texto em palavras, estimando a posição x de cada uma (o PDF pode juntar células num item só)
  function tokens(l) {
    const out = [];
    for (const t of l) {
      const w = 2 * (t.c - t.x), n = t.s.length || 1;
      const re = /\S+/g; let m;
      while ((m = re.exec(t.s))) { const x = t.x + w * m.index / n, ww = w * m[0].length / n; out.push({ s: m[0], x, c: x + ww / 2 }); }
    }
    return out;
  }
  const temData = l => l.some(t => /\d{1,2}\/\d{1,2}\/\d{4}/.test(t.s));
  function parseProgressao(pages) {
    const L = linhasItens(pages);
    // cabeçalho: a linha que tem "Classe" e "Padrão" (e até duas linhas sem data logo acima ou abaixo, para rótulos em 2 linhas)
    const txt = l => l.map(t => t.s).join(' ').toUpperCase();
    // ignora linhas de identificação do tipo "Classe: C  Padrão: 13" (referência atual) e fica com o cabeçalho seguido de dados
    const ehCab = l => { const t = txt(l); return /CLASSE/.test(t) && /PADR/.test(t) && !/CLASSE\s*:|PADR[AÃ]O\s*:/.test(t) && !temData(l); };
    let iCab = -1;
    for (let i = 0; i < L.length; i++) if (ehCab(L[i]) && L.slice(i + 1, i + 4).some(l => temData(l) && DT1.test(tokens(l)[0].s))) { iCab = i; break; }
    if (iCab < 0) iCab = L.findIndex(ehCab);
    if (iCab < 0) return parseProgressaoRegex(pages);
    const cab = [...L[iCab]];
    for (const d of [-1, -2, 1]) { const l = L[iCab + d]; if (!l || temData(l) || !l.some(t => /[A-Za-zÀ-ú]/.test(t.s)) || l.some(t => /[A-Za-zÀ-ú]:/.test(t.s))) { if (d < 0) continue; else break; } cab.push(...l); }   // "Nome:"/"Cargo:" acima do cabeçalho não são rótulos de coluna
    const grupos = [];
    for (const t of cab.sort((a, b) => a.c - b.c)) {
      const g = grupos.find(g => Math.abs(g.c - t.c) < 18 || (t.c >= g.x0 && t.c <= g.x1));
      if (g) { g.txt.push(t); g.x0 = Math.min(g.x0, t.x); g.x1 = Math.max(g.x1, t.x + 2 * (t.c - t.x)); g.c = (g.x0 + g.x1) / 2; }
      else grupos.push({ c: t.c, x0: t.x, x1: t.x + 2 * (t.c - t.x), txt: [t] });
    }
    for (const g of grupos) g.col = colunaDe(g.txt.sort((a, b) => a.x - b.x).map(t => t.s).join(' '));
    if (!grupos.some(g => g.col === 'classe')) return parseProgressaoRegex(pages);
    const out = [];
    for (let i = iCab + 1; i < L.length; i++) {
      const tk = tokens(L[i]); if (!tk.some(t => DT1.test(t.s))) continue;
      const v = {};
      for (const t of tk) {
        let best = null, bd = 1e9; for (const g of grupos) { const d = t.c < g.x0 ? g.x0 - t.c : t.c > g.x1 ? t.c - g.x1 : 0; const dd = d * 1000 + Math.abs(g.c - t.c); if (dd < bd) { bd = dd; best = g; } }
        (v[best.col] = v[best.col] || []).push(t.s);
      }
      const j = k => (v[k] || []).join(' ').trim();
      const dt = k => { const m = /\d{1,2}\/\d{1,2}\/\d{4}/.exec(j(k)); return m ? isoBR(m[0]) : null; };
      const ini = dt('ini') || isoBR(tk.find(t => DT1.test(t.s)).s), fim = dt('fim');
      let classe = j('classe'), padrao = j('padrao');
      if (!padrao && /\s/.test(classe)) { const m = /^(.*\S)\s+(\S+)$/.exec(classe); classe = m[1]; padrao = m[2]; }
      if (!classe && /\s/.test(padrao)) { const m = /^(\S+)\s+(.*)$/.exec(padrao); classe = m[1]; padrao = m[2]; }
      const sit = j('situacao').toUpperCase();
      const revogada = !!dt('revog') || /REVOG|CANCEL|INV[AÁ]LID|ANULAD|SEM EFEITO|TORNAD/.test(sit);
      if (!ini || !classe) continue;
      out.push({ ini, fim, revogada, classe: classe.toUpperCase().replace(/\s*-\s*/, '-').replace(/^([A-D])-$/, '$1'), padrao: padrao.toUpperCase(), tipo: j('tipo') });
    }
    return out.length ? out.sort((a, b) => a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : 0) : parseProgressaoRegex(pages);
  }

  // ---------------------------------------------------------------- relatórios em planilha (CSV, XLS, XLSX)
  // rows: matriz de células (texto). Reconhece o cabeçalho pelos nomes das colunas e o tipo pelo cabeçalho e pelo nome do arquivo.
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  function dataCel(v) {
    const s = String(v == null ? '' : v).trim(); let m;
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s))) { const y = m[3].length === 2 ? ((+m[3] < 50 ? '20' : '19') + m[3]) : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
    if (/^\d{4,5}(\.\d+)?$/.test(s) && +s > 20000 && +s < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(+s) * 864e5); return d.toISOString().slice(0, 10); }
    return null;
  }
  function tabelaRelatorio(rows, nomeArq) {
    const nome = norm(nomeArq);
    let iH = -1, H = null;
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const h = rows[i].map(norm); const t = h.join(' | ');
      const k = [/CLASSE/, /PADR/, /FUN[CÇ]/, /DESIGNA|NOMEA/, /DISPENSA|EXONERA/, /INCORPORA|QUINTOS|DECIMOS|FRACAO/, /ANUENIO|PERCENTUAL/, /SUBSTITU/, /MUDANCA|ALTERACAO|INICIO|VIGENCIA|CONCESSAO/, /FIM|TERMINO/].filter(r => r.test(t)).length;
      if (k >= 2) { iH = i; H = h; break; }
    }
    if (iH < 0) return { tipo: null, rows: [] };
    const ht = H.join(' | ');
    const tipo = (/CLASSE/.test(ht) && /PADR/.test(ht)) || /PROGRESS|ENQUADRA/.test(nome) ? 'PROGRESSAO'
      : /SUBSTITU/.test(ht) || /SUBSTITU/.test(nome) ? 'SUBSTITUICOES'
      : /INCORPORA|QUINTOS|DECIMOS|FRACAO|VPNI/.test(ht) || /VPNI|QUINTOS|DECIMOS/.test(nome) ? 'VPNI'
      : /ANUENIO|PERCENTUAL ACUM|ADICIONAL POR TEMPO/.test(ht) || /\bATS\b|ANUENIO/.test(nome) ? 'ATS'
      : /FUN[CÇ]|COMISS/.test(ht) || /FUNC/.test(nome) ? 'FUNCOES' : null;
    const col = (...res) => H.findIndex(h => h && res.some(r => r.test(h)));
    const cIni = col(/MUDANCA/, /DATA DA ALTERACAO|DT\.? ALTERACAO$/, /INICIO|INICIAL|DESIGNA|NOMEA|CONCESSAO|VIGENCIA|A PARTIR/, /^DATA$/);
    const cFim = col(/FIM|FINAL|TERMINO|DISPENSA|EXONERA/), cRev = col(/REVOGA/), cSit = col(/SITUA/);
    const cCl = col(/^CLASSE/), cPd = col(/PADR/), cPct = col(/PERCENTUAL ACUM|ACUMULADO/, /PERCENTUAL|%/);
    const out = [];
    for (const r of rows.slice(iH + 1)) {
      const cel = i => i >= 0 ? String(r[i] == null ? '' : r[i]).trim() : '';
      const linha = r.map(x => String(x == null ? '' : x)).join(' ');
      const ini = dataCel(cel(cIni)) || (r.map(dataCel).find(Boolean) || null); if (!ini) continue;
      const fim = dataCel(cel(cFim));
      if (tipo === 'PROGRESSAO') {
        let classe = cel(cCl), padrao = cel(cPd); if (!classe) continue;
        const revogada = !!dataCel(cel(cRev)) || /REVOG|CANCEL|INV[AÁ]LID|ANULAD|SEM EFEITO/i.test(cel(cSit));
        out.push({ ini, fim, revogada, classe: classe.toUpperCase().replace(/\s*-\s*/, '-'), padrao: padrao.toUpperCase() });
      } else if (tipo === 'FUNCOES' || tipo === 'SUBSTITUICOES') {
        const m = /\b((?:FC|CJ|DAS)\s*-?\s*\d+)\b/i.exec(linha); if (!m) continue;
        const cod = m[1].toUpperCase().replace(/\s+/g, '').replace(/^(FC|CJ|DAS)-?(\d)$/, '$1-0$2').replace(/^(FC|CJ|DAS)(\d)/, '$1-$2');
        const cNome = col(/DESCRI|DENOMINA|^FUNCAO$|NOME DA FUN/);
        out.push({ cod, nome: cNome >= 0 ? cel(cNome) : '', ini, fim });
      } else if (tipo === 'VPNI') {
        const m = /\b((?:FC|CJ|DAS)\s*-?\s*\d+)\b/i.exec(linha); if (!m) continue;
        if (/\bSIM\b/i.test(cel(col(/PERDA/)))) continue;
        out.push({ cod: m[1].toUpperCase().replace(/\s+/g, '').replace(/^(FC|CJ|DAS)(\d)/, '$1-$2'), tipo: /QUINT/i.test(linha) ? 'QUINTOS' : 'DECIMOS', natureza: /JUDIC/i.test(linha) ? 'JUDICIAL' : 'ADMINISTRATIVA', ini, fim });
      } else if (tipo === 'ATS') {
        const pct = parseFloat(String(cel(cPct)).replace('%', '').replace(',', '.')); if (!isFinite(pct)) continue;
        out.push({ ini, pct });
      }
    }
    return { tipo, rows: out.sort((a, b) => a.ini < b.ini ? -1 : 1) };
  }
  // CSV: separador detectado (; , tab) e aspas
  function lerCSV(texto) {
    const linha1 = texto.split(/\r?\n/).find(l => l.trim()) || '';
    const sep = [';', '\t', ','].sort((a, b) => linha1.split(b).length - linha1.split(a).length)[0];
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (q) { if (ch === '"') { if (texto[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
      if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; } else cur += ch;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  // formato antigo, sem cabeçalho identificável
  function parseProgressaoRegex(pages) {
    const out = [];
    for (const l of linhas(pages)) {
      const m = /^\D{0,40}?(\d{1,2}\/\d{1,2}\/\d{4})(?:\s+(\d{1,2}\/\d{1,2}\/\d{4}))?/.exec(l); if (!m) continue;
      const resto = l.slice(m.index + m[0].length);
      const cp = /(?:^|\s)((?:N[ISA]\s*-\s*)?[A-D]|N[ASI])\s*-?\s*([IVX]{1,3}|\d{1,2})(?=\s|$)/.exec(resto); if (!cp) continue;
      out.push({ ini: isoBR(m[1]), fim: m[2] ? isoBR(m[2]) : null, revogada: /REVOG|CANCEL|INV[AÁ]LID/i.test(resto), classe: cp[1].replace(/\s/g, '').toUpperCase(), padrao: cp[2].toUpperCase() });
    }
    return out.sort((a, b) => a.ini < b.ini ? -1 : 1);
  }


  // progressão lida por OCR (relatório em imagem): datas confiáveis, classe/padrão só como pista
  function parseProgressaoTexto(texto) {
    const out = [];
    for (const raw of String(texto).split(/\n/)) {
      const l = raw.trim(); if (!/^\d{2}\/\d{1,3}\/\d{4}/.test(l)) continue;
      const ds = [], re = /(\d{2})\/(\d{1,3})\/(\d{4})/g; let m, fimDatas = 0;
      while ((m = re.exec(l)) && ds.length < 3) {
        const entre = l.slice(fimDatas, m.index).trim();
        if (ds.length && entre && !/^[\s—–\-|_.,:;'"]*$/.test(entre)) break;
        ds.push(`${m[3]}-${m[2].slice(-2).padStart(2, '0')}-${m[1]}`); fimDatas = re.lastIndex;
      }
      const resto = l.slice(fimDatas).split(/[NMH][ÍI]VEL/i)[0].trim();
      out.push({ ini: ds[0], fim: ds.length >= 2 ? ds[1] : null, revogada: ds.length >= 3, dica: resto });
    }
    return out;
  }

  // AQ: formato ainda não validado com relatório real — leitura por palavras-chave
  function parseAQ(pages) {
    const out = [];
    for (const l of linhas(pages)) {
      const ds = datas(l); if (!ds.length) continue;
      const u = l.toUpperCase();
      const tipo = /DOUTOR/.test(u) ? 'DOUTORADO' : /MESTR/.test(u) ? 'MESTRADO' : /ESPECIALIZ|P[ÓO]S-?GRAD/.test(u) ? 'ESPECIALIZACAO'
        : /TREINAM|CAPACIT|A[ÇC][ÕO]ES? DE/.test(u) ? 'TREINAMENTO' : /GRADUA/.test(u) ? 'GRADUACAO_TECNICO' : null;
      if (!tipo) continue;
      const pm = /(\d+(?:,\d+)?)\s*%/.exec(l);
      out.push({ tipo, ini: ds[0], fim: ds[1] || null, pct: pm ? +pm[1].replace(',', '.') : null });
    }
    return out;
  }
  // junta leituras de OCR feitas em resoluções diferentes (uma pode perder linhas que a outra pega)
  const dataOk = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return !!m && +m[1] >= 1950 && +m[1] <= 2100 && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31; };
  function juntarProgressoes(listas) {
    const out = new Map();
    for (const lst of listas) for (const p of lst) {
      if (!dataOk(p.ini) || (p.fim && !dataOk(p.fim))) continue;
      const k = p.ini + '|' + (p.revogada ? 1 : 0);
      if (!out.has(k)) out.set(k, Object.assign({}, p));
    }
    return [...out.values()].sort((a, b) => a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : (a.revogada ? -1 : 1));
  }

  // dados do servidor no cabeçalho do relatório de progressão (Sistema de Gestão de RH)
  function dadosServidor(pages) {
    const t = linhas(pages).slice(0, 25).join('\n'), o = {};
    let m;
    if ((m = /Nome\s*:\s*([A-ZÀ-Ú][A-ZÀ-Ú .'-]+?)(?:\s{2,}|\s+Data|$)/m.exec(t))) o.nome = m[1].trim();
    if ((m = /Data de Exerc[ií]cio\s*:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(t))) o.exercicio = isoBR(m[1]);
    if ((m = /Data (?:da )?Posse\s*:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(t))) o.posse = isoBR(m[1]);
    if ((m = /Cargo\s*:\s*(T[ÉE]CNICO|ANALISTA|AUXILIAR)\s+JUDICI[ÁA]RIO/i.exec(t))) o.cargo = m[1].toUpperCase().replace('TECNICO', 'TÉCNICO') + ' JUDICIÁRIO';
    if ((m = /Espec[ií]?l?idade\s*:\s*([^\n]+)/i.exec(t))) { const e = m[1].toUpperCase(); o.especialidade = /SEGURAN|POL[IÍ]CIA/.test(e) ? 'SEGURANCA' : /MANDADO|OFICIAL/.test(e) ? 'OFICIAL' : ''; }
    return o;
  }

  // ------------------------------------------------------------------ CTC / declaração de tempo de contribuição (SEINFO)
  // A DIPROF nem sempre recebe os relatórios do RH: a CTC traz cargo, período, progressão, funções, anuênios, quintos,
  // afastamentos e se a contribuição foi limitada ao teto do RGPS. Formatos: CTC/DTC do SEI (texto) e CTC antiga digitalizada
  // (texto de OCR, com ruído — usa-se o que for legível).
  const ROM = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
  const dBR = s => { const m = /(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
  const RXD = /(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/g;
  function secao(ls, ini, fins) {
    const i = ls.findIndex(l => ini.test(l)); if (i < 0) return [];
    const out = [];
    for (let j = i + 1; j < ls.length; j++) { if (fins.some(f => f.test(ls[j]))) break; out.push(ls[j]); }
    return out;
  }
  const FIM_SEC = [/^\s*(\d+ ?- ?)?(FREQU[ÊE]NCIA|AVERBA|EXERC[ÍI]CIO DE CARGO|ANU[ÊE]NIOS|INCORPORA|OBSERVA[ÇC]|PROGRESS[ÃA]O FUNCIONAL|F[ÉE]RIAS|DESLIGAMENTO|CERTIFICO|VANTAGENS|INFORMA[ÇC][ÃA]O CESS)/i];
  function parseCTC(pages) {
    const ls = (typeof pages === 'string' ? pages.split('\n').map(l => l.replace(/\s+/g, ' ').trim().normalize('NFC')) : linhas(pages)).filter(l => !/^(Certid|Declara)\S* de Tempo de Contribui\S* \d+ .*SEI /i.test(l) && !/^id[ãa]o de Tempo/i.test(l));
    const t = ls.join('\n'), flat = t.replace(/\s+/g, ' '), up = flat.toUpperCase();
    const meta = {};
    // cargo (e especialidade)
    const mcg = /CARGO EFETIVO:?\s*(.{0,120})/i.exec(flat);
    if (mcg) {
      const c = mcg[1].toUpperCase();
      meta.cargo = /ANALISTA/.test(c) ? 'ANALISTA JUDICIÁRIO' : /T[ÉE]CNICO/.test(c) ? 'TÉCNICO JUDICIÁRIO' : /AUXILIAR/.test(c) ? 'AUXILIAR JUDICIÁRIO' : /JUIZ/.test(c) ? 'JUIZ' : '';
      meta.cargoTexto = mcg[1].replace(/\s*(REGIME JUR|ÓRG[ÃA]O DE LOTA).*$/i, '').trim();
      // leiaute em duas colunas ("CARGO EFETIVO: REGIME JURÍDICO:"): o cargo vem nas linhas de baixo, às vezes quebrado
      const ic = ls.findIndex(l => /CARGO EFETIVO/i.test(l));
      if (ic >= 0) {
        const partes = [ls[ic].replace(/.*CARGO EFETIVO:?/i, '').replace(/REGIME JUR\S*:?/i, '').trim()];
        for (let j = ic + 1; j < Math.min(ls.length, ic + 4); j++) { if (/^(CLASSE|DOCUMENTO|[ÓO]RG[ÃA]O|REGIME|DATA|PUBLICA|LEI\b)/i.test(ls[j])) break; partes.push(ls[j]); }
        const tx = partes.join(' ').replace(/\s*Estatut[áa]rio\s*[–-]?\s*(Lei\s*)?(n?º?\s*)?8\.?112\/?(19)?90/i, ' ').replace(/\s+/g, ' ').trim();
        if (tx.length > meta.cargoTexto.length && /JUDICI|JUIZ/i.test(tx)) meta.cargoTexto = tx;
      }
      const ce = (c + ' ' + meta.cargoTexto).toUpperCase();
      meta.especialidade = /OFICIAL DE JUSTI|ESP(\.|ECIALIDADE)?:?\s*OFICIAL/.test(ce) ? 'OFICIAL' : /SEGURAN|POL[ÍI]CIA|AGENTE DE/.test(ce) ? 'SEGURANCA' : '';
    }
    const ex = /EFETIVO EXERC[ÍI]CIO:?\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/i.exec(flat) || /POSSE:?\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/i.exec(flat);
    if (ex) meta.exercicio = dBR(ex[1]);
    const per = /PER[ÍI]ODO DE CONTRIBUI\S*[^:]*:?\s*(?:DE\s+)?(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})\s*(?:A|ATÉ|ATE)\s*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})/i.exec(flat);
    if (per) { meta.periodoIni = dBR(per[1]); meta.periodoFim = dBR(per[2]); }
    const vac = /(VAC[ÂA]NCIA|EXONERA\S*|DECLARADO VAGO A PARTIR DE|DESLIGAD\S* EM|APOSENTADORIA)\D{0,40}(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/i.exec(flat);
    if (vac) meta.vacancia = dBR(vac[2]);
    meta.inicio = meta.periodoIni || meta.exercicio || null;
    meta.fim = meta.periodoFim || null;
    // mais de um período na mesma certidão ("De 18/11/1999 a 27/07/2014. … De 20/12/2016 a 20/08/2024."): o período vai do
    // primeiro início ao último fim, e o que fica entre eles é intervalo sem contribuição
    { const i0 = flat.search(/PER[ÍI]ODO DE CONTRIBUI/i);
      if (i0 >= 0) { const tr = flat.slice(i0, i0 + 400).split(/FONTE DE INFORMA|DESTINA[ÇC][ÃA]O|FREQU[ÊE]NCIA/i)[0];
        const ps = [...tr.matchAll(/(?:DE\s+)?(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})\s*(?:A|ATÉ|ATE)\s*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})/gi)].map(m => ({ ini: dBR(m[1]), fim: dBR(m[2]) })).filter(p => p.ini && p.fim && p.ini <= p.fim).sort((x, y) => x.ini < y.ini ? -1 : 1);
        if (ps.length > 1) {
          const dia = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
          meta.periodos = ps; meta.inicio = meta.periodoIni = ps[0].ini; meta.fim = meta.periodoFim = ps[ps.length - 1].fim;
          meta.lacunas = []; for (let i = 1; i < ps.length; i++) { const a = dia(ps[i - 1].fim, 1), b = dia(ps[i].ini, -1); if (a <= b) meta.lacunas.push({ ini: a, fim: b }); }
        } } }
    // declaração com mais de um provimento (modelo da Portaria MPS 2.010/2025, "DADOS FUNCIONAIS 2º PROVIMENTO"):
    // a RBC vai do 1º exercício ao fim do último período; cargo e especialidade são os do último provimento.
    // Os períodos de cada provimento não servem de início (já vieram com o ano trocado, "DE 01/09/2014 A 03/04/2014")
    const provs = [...flat.matchAll(/DADOS FUNCIONAIS\s*\d+\s*\S?\s*PROVIMENTO/gi)];
    const cargoProv = [];
    if (provs.length > 1) {
      for (let i = 0; i < provs.length; i++) { const b = flat.slice(provs[i].index, i + 1 < provs.length ? provs[i + 1].index : undefined).toUpperCase();
        const mb = /CARGO EFETIVO(?: EXERCIDO)?:?\s*(.{0,60})/.exec(b); const c = mb ? mb[1] : '';
        cargoProv.push(/ANALISTA/.test(c) ? 'ANALISTA JUDICIÁRIO' : /T[ÉE]CNICO/.test(c) ? 'TÉCNICO JUDICIÁRIO' : /AUXILIAR/.test(c) ? 'AUXILIAR JUDICIÁRIO' : ''); }
      const ult = flat.slice(provs[provs.length - 1].index);
      const mc2 = /CARGO EFETIVO(?: EXERCIDO)?:?\s*(.{0,160})/i.exec(ult);
      if (mc2) { const c = mc2[1].replace(/\s*(REGIME JUR\S*:?\s*ESTATUT\S*\s*(LEI\s*)?8\.?112)/i, ' ').replace(/\s*(ÓRG[ÃA]O DE LOTA|ATO DE NOMEA).*$/i, '').replace(/[|\[\]]/g, ' ').replace(/\s+/g, ' ').trim(), cu = c.toUpperCase();
        meta.cargo = /ANALISTA/.test(cu) ? 'ANALISTA JUDICIÁRIO' : /T[ÉE]CNICO/.test(cu) ? 'TÉCNICO JUDICIÁRIO' : /AUXILIAR/.test(cu) ? 'AUXILIAR JUDICIÁRIO' : meta.cargo;
        meta.cargoTexto = c; meta.especialidade = /OFICIAL DE JUSTI|ESP(\.|ECIALIDADE)?:?\s*OFICIAL/.test(cu) ? 'OFICIAL' : /SEGURAN|POL[ÍI]CIA|AGENTE DE/.test(cu) ? 'SEGURANCA' : ''; }
      const fins = [...flat.matchAll(/PER[ÍI]ODO DE CONTRIBUI\S*[^:]*:?\s*(?:DE\s+)?\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}\s*(?:A|ATÉ|ATE)\s*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})/gi)].map(m => dBR(m[1])).filter(Boolean).sort();
      if (meta.exercicio) meta.inicio = meta.periodoIni = meta.exercicio;
      if (fins.length) meta.fim = meta.periodoFim = fins[fins.length - 1];
      meta.provimentos = provs.length;
    }
    // modelo de 2025: "DATA DE ENCERRAMENTO / AFASTAMENTO" do último provimento = data da exoneração na certidão de RBC
    { const enc = [...flat.matchAll(/ENCERRAMENTO\s*\/?\s*AFASTAMENTO:?\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/gi)].pop(); if (enc) meta.exoneracao = dBR(enc[1]); }
    // exoneração sem a data legível (coluna ao lado da admissão): produz efeito no dia seguinte ao fim do período de contribuição
    if (!meta.exoneracao && meta.fim && /EXONERA/i.test(flat)) { const d = new Date(meta.fim + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); meta.exoneracao = d.toISOString().slice(0, 10); }
    // dados para o cabeçalho da RBC (ficam só no navegador)
    const tiraSexo = n => n && n.replace(/\s+(MASCULINO|FEMININO|[MF])$/, '').trim();
    let mm = /SERVIDOR(?:\(A\))?:?\s*([A-ZÀ-Ú][A-ZÀ-Ú .']{4,80}?)\s+(?:SEXO|MATR|CPF|CI\b|$)/.exec(flat) || /NOME(?: DO SERVIDOR)?:\s*([A-ZÀ-Ú][A-ZÀ-Ú .']{4,80}?)\s+(?:SEXO|MATR|CPF|$)/.exec(flat);
    if (mm) meta.nome = tiraSexo(mm[1].trim());
    mm = /MATR[ÍI]CULA:?\s*(\d[\d. ]{2,14}\d)/.exec(flat); if (mm) meta.matricula = mm[1].replace(/\s+/g, '');
    mm = /\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/.exec(flat); if (mm) meta.cpf = mm[1];
    mm = /PIS\s*\/?\s*PASEP:?.{0,120}?\b(\d{1,3}\.\d{3}\.\d{3}\.\d{2,3}-?\d|\d{11})\b/i.exec(flat); if (mm) meta.pis = mm[1];
    mm = /NASCIMENTO:?.{0,160}?(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})/i.exec(flat); if (mm) meta.nascimento = (dBR(mm[1]) || '').split('-').reverse().join('/');
    mm = /NOME DA M[ÃA]E:?\s*([A-ZÀ-Úa-zà-ú][A-Za-zÀ-ú .']{4,80}?)\s+(?:DATA|NASC|CPF|PIS|$)/.exec(flat);
    if (mm) meta.mae = mm[1].trim();
    else {
      // "FILIAÇÃO: PAI e MÃE" (uma ou mais linhas, às vezes intercaladas com a data de nascimento): a mãe vem por último
      const i = ls.findIndex(l => /FILIA[ÇC][ÃA]O/i.test(l));
      if (i >= 0) {
        const partes = [];
        for (let j = i; j < Math.min(ls.length, i + 6); j++) {
          if (j > i && /ENDERE|CARGO|^RG\b|^CI\b|ADMISS|SEXO|LOTA|DADOS FUNCIONAIS|PROVIMENTO|^\d+ ?-/i.test(ls[j])) break;
          const t = ls[j].replace(/.*FILIA[ÇC][ÃA]O:?/i, ' ').replace(/DATA DE NASCIMENTO:?|NASCIMENTO:?|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}/gi, ' ').replace(/[|\[\]{}_]/g, ' ').replace(/\s+/g, ' ').trim();
          if (t && /^[A-Za-zÀ-ú .']+$/.test(t)) partes.push(t);
        }
        const tudo = partes.join(' ').trim();
        const porE = tudo.split(/\s+e\s+/i).map(x => x.trim()).filter(x => x.length > 3);
        const nomes = porE.length > 1 ? porE : partes.length === 2 ? partes : porE;   // "PAI e MÃE" quebrado em linhas: o " e " decide
        meta.filiacao = nomes.length > 1 ? nomes : partes;
        if (meta.filiacao.length) meta.mae = meta.filiacao[meta.filiacao.length - 1];
      }
    }
    if (!meta.nome) {
      const i = ls.findIndex(l => /^\s*(SERVIDOR(?:\(A\))?|NOME):?\s*$/i.test(l) || /^\s*SERVIDOR(?:\(A\))?:?\s+SEXO/i.test(l));
      if (i >= 0 && ls[i + 1]) { const m2 = /^([A-ZÀ-Ú][A-ZÀ-Ú .']{4,80}?)(?:\s+[MF]\s|\s+\d|\s*$)/.exec(ls[i + 1].trim()); if (m2) meta.nome = tiraSexo(m2[1].trim()); }
    }
    // leiaute da SEINFO (2019): linha de rótulos "SERVIDOR: SEXO: MATRÍCULA:" e, abaixo, "Nome Sobrenome Masculino 308171535"
    { const i = ls.findIndex(l => /^\s*SERVIDOR(?:\(A\))?:?\s+SEXO:?\s+MATR[ÍI]CULA:?\s*$/i.test(l));
      const m3 = i >= 0 && ls[i + 1] && /^(.+?)\s+(Masculino|Feminino|M|F)\s+(\d[\d.\-\s]{3,16}\d)\s*$/i.exec(ls[i + 1].trim());
      if (m3) { meta.nome = m3[1].trim(); meta.matricula = m3[3].replace(/\s+/g, '');
        // sobrenome que não coube na coluna (continua na linha de baixo)
        const cont = (ls[i + 2] || '').trim();
        if (/^[A-ZÀ-Úa-zà-ú][A-Za-zÀ-ú .']{1,50}$/.test(cont) && !/:|FILIA|ENDERE|CPF|ÓRG|IDENTID/i.test(cont)) meta.nome += ' ' + cont; } }
    if (meta.nome) meta.nome = tiraSexo(meta.nome);
    mm = /(CERTID[ÃA]O|DECLARA[ÇC][ÃA]O)(?: COMPLEMENTAR)? DE TEMPO DE (?:CONTRIBUI[ÇC][ÃA]O|SERVI[ÇC]O).{0,80}?\bN(?:[º°o]\.?|\.|\s)\s*(\d+\s*\/\s*\d{4})/i.exec(flat);
    const tipoDoc = /DECLARA[ÇC][ÃA]O(?: COMPLEMENTAR)? (?:DE|À) /i.test(flat.slice(0, 1500)) && !/CERTID[ÃA]O DE TEMPO/i.test(flat.slice(0, 600)) ? 'DECLARAÇÃO DE TEMPO DE CONTRIBUIÇÃO' : 'CERTIDÃO DE TEMPO DE CONTRIBUIÇÃO';
    if (mm) meta.ctcNumero = mm[2].replace(/\s+/g, '');
    const assin = [...flat.matchAll(/assinado eletronicamente por [^,]{3,80},[^,]{0,80}?,? em (\d{2}\/\d{2}\/\d{4})/gi)].map(x => x[1]);
    const vit = [...flat.matchAll(/Vit[óo]ria(?:-ES)?,?\s*(?:em\s*)?(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/gi)].map(x => x[1].padStart(2, '0') + '/' + x[2].padStart(2, '0') + '/' + x[3]);
    meta.ctcData = assin[assin.length - 1] || vit[vit.length - 1] || '';   // última assinatura (a da Secretária completa o documento)
    meta.tipoDoc = tipoDoc;
    meta.referencia = tipoDoc === 'DECLARAÇÃO DE TEMPO DE CONTRIBUIÇÃO' ? `${tipoDoc}${meta.ctcData ? ' DATADA DE ' + meta.ctcData : ''}` : `${tipoDoc}${meta.ctcNumero ? ' Nº ' + meta.ctcNumero : ''}${meta.ctcData ? ', de ' + meta.ctcData : ''}`;
    mm = /SEI\s+(\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})/.exec(flat); if (mm) meta.processo = mm[1];
    // previdência complementar: teto do RGPS
    if (/LIMITAD\S* AO TETO DO (REGIME GERAL|RGPS)/.test(up)) meta.teto = 'sim';
    else if (/\bE ADERIU AO REGIME DE PREVID[ÊE]NCIA COMPLEMENTAR|\bE OPTOU PELA ADES[ÃA]O/.test(up) && !/N[ÃA]O OPTOU PELA ADES/.test(up)) meta.teto = 'migrou';
    else if (/N[ÃA]O ADERIU AO REGIME DE PREVID[ÊE]NCIA COMPLEMENTAR|N[ÃA]O OPTOU PELA ADES/.test(up)) meta.teto = 'nao';
    const mig = /(?:ADERIU|MIGRA\S*|OP[ÇC][ÃA]O)[^.]{0,160}?(?:EM|A PARTIR DE|DESDE)\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/i.exec(flat);
    if (meta.teto === 'migrou' && mig) meta.tetoDesde = dBR(mig[1]);
    // progressão: "Classe A, Padrão 1 = de 02/06/2023 a 01/06/2024 - ...", "Classe D, Padrão III = ...", "Classe A, Ref. NA-03 = ..."
    const PROGRESSAO = [];
    const rx = /CLASSE\s+([A-D])\s*,?\s*(?:PADR[ÃA]O|REF\.?|REFER[ÊE]NCIA)\s*([A-Z]{2}\s*-?\s*\d+|[IVX]+|\d+)\s*=?\s*(?:DE\s+|A PARTIR DE\s+|DESDE\s+)?(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})(?:\s*(?:A|ATÉ|ATE)\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4}))?/gi;
    for (const m of flat.matchAll(rx)) {
      let classe = m[1].toUpperCase(), padrao = m[2].toUpperCase().replace(/\s+/g, '');
      const nv = /^(N[AIS])-?(\d+)$/.exec(padrao); if (nv) { classe = nv[1]; padrao = String(+nv[2]); }
      else if (/^\d+$/.test(padrao)) padrao = String(+padrao);
      // mais de um provimento: a seção de progressão é dividida por "1º provimento", "2º provimento"; a linha leva o cargo do provimento
      let cargo;
      if (cargoProv.length > 1) { const ant = [...flat.slice(0, m.index).matchAll(/(\d+)\s*\S?\s*PROVIMENTO/gi)].pop(); const c = ant && cargoProv[+ant[1] - 1]; if (c && c !== meta.cargo) cargo = c; }
      // "(REVOGADA)" depois das datas, antes da próxima linha de classe
      const resto = flat.slice(m.index + m[0].length, m.index + m[0].length + 80).split(/CLASSE\s+[A-D]\s*,/i)[0];
      PROGRESSAO.push(Object.assign({ ini: dBR(m[3]), fim: dBR(m[4]) || '', classe, padrao, origem: 'relatorio', fonte: 'CTC' }, cargo ? { cargo } : {}, /REVOGAD/i.test(resto) ? { revogada: true } : {}));
    }
    // progressões retificadas com prescrição ("…prescritos os direitos relacionados a período anterior a 11/11/2008, sendo gerado
    // efeito financeiro apenas após esta data"): o padrão devido só vale na RBC a partir dessa data
    { const m = /PRESCRIT\S*[^.]{0,120}?ANTERIOR A\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/i.exec(flat) || /EFEITO\S* FINANCEIRO\S*[^.]{0,40}?(?:A PARTIR DE|AP[ÓO]S|DESDE)\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/i.exec(flat);
      if (m && /PROGRESS/i.test(flat.slice(Math.max(0, m.index - 300), m.index + 200))) meta.efeitoProgDesde = dBR(m[1]); }
    // CTC antiga: "Cargo efetivo: Técnico Judiciário, Classe C, Padrão 15" (referência na data da certidão)
    const atual = /CARGO EFETIVO:?[^,]{0,60},\s*CLASSE\s+([A-D])\s*,\s*PADR[ÃA]O\s+(\w+)/i.exec(flat);
    if (atual) meta.refFinal = atual[1].toUpperCase() + '-' + atual[2];
    // funções comissionadas
    const FUNCOES = [], SUBSTITUICOES = [];
    let ult = null;
    let lsF = secao(ls, /CARGO EM COMISS[ÃA]O\s*\/\s*FUN[ÇC][ÃA]O COMISSIONADA|EXERC[ÍI]CIO DE CARGO EM COMISS|^\s*(\d+ ?- ?)?FUN[ÇC][ÕO]ES:?\s*$/i, FIM_SEC);
    // tabela da DIPROF: nome de função antiga sem o código na CTC → nível FC
    const NOME_FC = [[/ASSISTENTE SECRET[ÁA]RIO/i, 'FC-05'], [/ASSISTENTE[\s-]+CHEFE/i, 'FC-04'], [/ASSISTENTE DE DIRETOR/i, 'FC-04'], [/ASSISTENTE DE JUIZ/i, 'FC-04'],
      [/CHEFE DE SERVI[ÇC]O/i, 'FC-04'], [/ENCARREGADO DE C[ÁA]LCULOS/i, 'FC-04'], [/ASSISTENTE ADMINISTRATIVO/i, 'FC-03'], [/SECRET[ÁA]RIO DE AUDI[ÊE]NCIA/i, 'FC-03'],
      [/ENCARREGADO DE PROTOCOLO/i, 'FC-02'], [/SECRET[ÁA]RIO ESPECIALIZADO/i, 'FC-02'], [/AUXILIAR ESPECIALIZADO/i, 'FC-01']];
    lsF = lsF.map(l => { if (/\b(FC|CJ|DAS)\s*-?\s*\d/i.test(l)) return l; const n = NOME_FC.find(([rx]) => rx.test(l.replace(RXD, ' ')));
      if (!n) return l; const m = n[0].exec(l); return l.slice(0, m.index + m[0].length) + ' ' + n[1] + l.slice(m.index + m[0].length); });
    const RXFL = /^[A-ZÀ-Ú][A-ZÀ-Ú .\-]{2,80}?\s(?:FC|CJ|DAS)\s*-?\s*\d{1,2}\b(?:\s*\(em substitui\S*\))?\s+\d{1,2}\/\d{1,2}\/\d{4}\s+a\s+\d{1,2}\/\d{1,2}\/\d{4}\s*$/i;
    if (!lsF.some(l => /\b(FC|CJ|DAS)\s*-?\s*\d/i.test(l))) lsF = ls.filter(l => RXFL.test(l));
    // rótulo da função centralizado na lista de datas (CTC da SEINFO de 2025: "FC-05 CHEFE DE SEÇÃO em Substituição" no meio
    // de 20 períodos): se há datas antes do primeiro código, cada linha vai para o rótulo mais próximo; senão, para o anterior
    const itensF = lsF.map((l, i) => ({ i, l, mc: /\b((?:FC|CJ|DAS)\s*-?\s*0?(\d+))\b/i.exec(l), ds: [...l.matchAll(RXD)].map(x => dBR(x[1])) }));
    const rotF = itensF.filter(x => x.mc).map(x => { const cod = x.mc[1].toUpperCase().replace(/\s+/g, '').replace(/^(FC|CJ|DAS)-?0?/, '$1-').replace(/-(\d)$/, '-0$1');
      const tira = t => t.replace(RXD, ' ').replace(/\s*\(?\s*em substitui\S*\)?/i, ' ').replace(/\b(a|até)\b/gi, ' ').replace(/[-–]/g, ' ').replace(/\s+/g, ' ').trim();
      const nome = tira(x.l.slice(0, x.mc.index)) || tira(x.l.slice(x.mc.index + x.mc[1].length));
      // "… FC-04 em" + linha seguinte "Substituição" (rótulo quebrado)
      const cont = itensF.slice(x.i + 1, x.i + 3).map(y => y.l).join(' ');
      return { i: x.i, cod, nome, subst: /em substitui/i.test(x.l) || (/\bem\s*$/i.test(x.l.replace(RXD, ' ').replace(/\s+a\s*$/i, '')) && /^\s*Substitui/i.test(cont.replace(RXD, ' ').replace(/^\s*(a\s+)+/i, '').trim())), soRotulo: !x.ds.length }; });
    // rótulo sem datas na própria linha (centralizado no bloco) ou datas antes do 1º rótulo: leiaute centralizado
    const centrF = rotF.length && (rotF.some(r => r.soRotulo) || itensF.some(x => x.ds.length && x.i < rotF[0].i));
    for (const x of itensF) {
      if (!x.ds.length) continue;
      // empate de distância: o rótulo sem datas próprias (o bloco é dele)
      const dist = o => Math.abs(o.i - x.i) - (o.soRotulo ? 0.5 : 0);
      const r = x.mc ? rotF.find(o => o.i === x.i) : centrF ? rotF.reduce((a, b) => dist(b) < dist(a) ? b : a) : [...rotF].reverse().find(o => o.i < x.i);
      if (!r) continue;
      // "1 a 13-6-1991" (CTC antiga): mesmo mês; "(em substituição)": substituição, não titularidade
      const dest = r.subst || /em substitui/i.test(x.l) ? SUBSTITUICOES : FUNCOES;
      for (let k = 0; k < x.ds.length; k += 2) dest.push({ cod: r.cod, nome: r.nome, ini: x.ds[k], fim: x.ds[k + 1] || null });
    }
    // anuênios: "1% a partir de 01/10/1995"
    const ATS = [];
    for (const l of secao(ls, /^\s*(\d+ ?- ?)?ANU[ÊE]NIOS/i, FIM_SEC)) {
      for (const m of l.matchAll(/(\d+(?:,\d+)?)\s*%\s*(?:A PARTIR DE|DESDE|EM)?\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})/gi)) ATS.push({ ini: dBR(m[2]), pct: +m[1].replace(',', '.'), fim: '' });
    }
    ATS.sort((a, b) => a.ini < b.ini ? -1 : 1);
    // quintos/décimos incorporados: "1/5 (um quinto) da função comissionada ... FC-3, com efeitos a partir de 17/07/1996 a 23/02/1997"
    const VPNI = [];
    const tq = secao(ls, /INCORPORA[ÇC][ÃA]O DE QUINTOS|INCORPORA[ÇC][ÕO]ES/i, FIM_SEC).join(' ').replace(/\s+/g, ' ');
    for (const m of tq.matchAll(/(\d+)\s*\/\s*(5|10)\b.{0,160}?((?:FC|CJ|DAS)\s*-?\s*\d+).{0,80}?A PARTIR DE\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})(?:\s*A\s*(\d{1,2}[\/.]\d{1,2}[\/.]\d{4}))?/gi)) {
      const cod = m[3].toUpperCase().replace(/\s+/g, '').replace(/^(FC|CJ|DAS)-?0?/, '$1-').replace(/-(\d)$/, '-0$1');
      // "concedido judicialmente … efeitos financeiros a partir de janeiro de 2006": judicial, a partir do efeito financeiro
      const resto = tq.slice(m.index, m.index + m[0].length + 160);
      const MES = { JANEIRO: 1, FEVEREIRO: 2, 'MARÇO': 3, MARCO: 3, ABRIL: 4, MAIO: 5, JUNHO: 6, JULHO: 7, AGOSTO: 8, SETEMBRO: 9, OUTUBRO: 10, NOVEMBRO: 11, DEZEMBRO: 12 };
      const ef = /EFEITOS? FINANCEIROS?[^.]{0,30}?(?:A PARTIR DE|DESDE)\s*(?:(\d{1,2}[\/.]\d{1,2}[\/.]\d{4})|(JANEIRO|FEVEREIRO|MAR[ÇC]O|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)\s+DE\s+(\d{4}))/i.exec(resto);
      const iniEf = ef ? (ef[1] ? dBR(ef[1]) : ef[3] + '-' + String(MES[ef[2].toUpperCase()]).padStart(2, '0') + '-01') : null;
      VPNI.push({ cod, tipo: m[2] === '5' ? 'QUINTOS' : 'DECIMOS', natureza: /JUDICIAL/i.test(resto) ? 'JUDICIAL' : 'ADMINISTRATIVA', parcelas: +m[1], ini: iniEf || dBR(m[4]), fim: dBR(m[5]) || '' });
    }
    // afastamentos e faltas (texto livre): só registro, a calculadora não desconta sem decisão
    const afast = [];
    for (const l of secao(ls, /^\s*(\d+ ?- ?)?OBSERVA[ÇC]/i, FIM_SEC)) { const ds = [...l.matchAll(RXD)].map(x => dBR(x[1])); if (ds.length) afast.push({ texto: l.trim(), ini: ds[0], fim: ds[1] || ds[0] }); }
    const freq = [];
    for (const l of secao(ls, /FREQU[ÊE]NCIA/i, [/^\s*(\d+ ?- ?)?(AVERBA|EXERC[ÍI]CIO DE CARGO|INFORMA[ÇC][ÃA]O CESS|DISCRIMINA)/i])) {
      const m = /^\s*((?:19|20)\d{2})\s+(\d+)\s+(.*)$/.exec(l); if (!m) continue;
      const nums = m[3].split(/\s+/).map(x => x === '-' ? 0 : +x).filter(x => !isNaN(x));
      freq.push({ ano: m[1], bruto: +m[2], liquido: nums.length ? nums[nums.length - 1] : +m[2], faltas: nums.length > 1 ? nums[0] : 0 });
    }
    return { meta, PROGRESSAO, FUNCOES, SUBSTITUICOES, ATS, VPNI, afastamentos: afast, frequencia: freq };
  }

  const api = { decodificarFonte, parseCTC, dadosServidor, tabelaRelatorio, lerCSV, dataCel, parseAQ, juntarProgressoes, parseProgressaoTexto, linhas, tipoRelatorio, codFuncao, parseSubstituicoes, parseFuncoes, parseVPNI, parseATS, parseProgressao, isoBR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RBCRelatorios = api;
})(typeof self !== 'undefined' ? self : this);
