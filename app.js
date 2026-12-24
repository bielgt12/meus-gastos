const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const ICONES = { Moradia: '🏠', 'Contas da casa': '💡', Mercado: '🛒', 'Restaurante e delivery': '🍕', Transporte: '🚗', 'Saúde': '💊', 'Educação': '📚', Lazer: '🎉', Roupas: '👕', Assinaturas: '📺', 'Dívidas e parcelas': '💳', Outros: '📦' };
const CHAVE = 'meus-gastos', FALHOU = 'Não foi salvo. Tente de novo.';
const PRIORIDADES = [['0', 'Essencial'], ['1', 'Importante'], ['2', 'Quando der']];
const $ = s => document.querySelector(s);
const icone = c => ICONES[c] || '🏷️';
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const reais = c => (Math.round(c) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const semCifrao = c => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inteiro = c => Math.round(c / 100).toLocaleString('pt-BR');
const pct = (v, t) => (v / t * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const centavos = t => Number(t.replace(/\D/g, '').slice(0, 10));
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const mesAtual = () => new Date().getMonth(), anoAtual = () => new Date().getFullYear();
const nomeMes = m => MESES[(m + 12) % 12].toLowerCase(); // -1 = dezembro do ano passado
const SEMANA = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const dia = d => d ? `${d.slice(8)}/${d.slice(5, 7)}` : 'sem data';

// ---------- guardado no iPhone: a ligação, a última planilha vista e a fila do que falta enviar ----------
let app = { nome: '', url: '', codigo: '', estado: null, fila: [], fotos: {} };
try { app = { ...app, ...JSON.parse(localStorage.getItem(CHAVE) || '{}') }; } catch { /* sem dados legíveis: pede a ligação de novo */ }
let tela = 'inicio', mes = mesAtual(), marcado = mesAtual(), digitado = 0, descricao = '', vezes = 1, filtro = '', parte = 'resumo', todas = false, larguras = [0, 0], rascunho = null, modo = 'pessoal', saiu = 0; // o app sempre abre no modo Pessoal
let enviando = null, situacao = ''; // situacao: '' | 'rede' | 'codigo' | 'falha'

function guardar(novo) {
  try { localStorage.setItem(CHAVE, JSON.stringify({ ...app, ...novo })); } catch { avisar('Não foi salvo: o iPhone está sem espaço para o app.'); return false; }
  app = { ...app, ...novo };
  return true;
}
// Os campos vazios são para a planilha que ainda está com o código antigo.
const tudo = () => comFila(virarAno({ ano: anoAtual(), contas: [], depois: [], guardado: [], dezembro: null, ...app.estado }, anoAtual()), app.fila);
const temModos = () => !!app.estado && 'combinados' in app.estado; // só o código novo da planilha separa por pessoa
const pessoal = () => modo === 'pessoal' && temModos(), dono = () => pessoal() ? app.nome : '';
const visto = () => vista(tudo(), dono()), fala = (casal, eu) => pessoal() ? eu : casal;
const codigoAntigo = () => !app.estado.ano && (avisar('Falta colar o código novo na planilha e publicar a Nova versão.'), true);
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function lancar(...ops) {
  const prontas = ops.map(op => ({ id: novoId(), ...op, ano: anoDe(op, anoAtual()) }));
  if (!guardar({ fila: [...app.fila, ...prontas] })) return null;
  sincronizar();
  return prontas;
}

async function chamar(url, codigo, ops) {
  const chaves = ops.filter(o => o.tipo === 'sonho' && o.novo && app.fotos[o.novo[4]]).map(o => o.novo[4]);
  const fotos = Object.fromEntries(chaves.map(k => [k, app.fotos[k]]));
  const r = await fetch(url, { method: 'POST', body: JSON.stringify({ codigo, ops, fotos, jaTenho: Object.keys(app.fotos) }), signal: AbortSignal.timeout(60000) });
  return r.json();
}

// Envia a fila e traz a planilha, um lote de cada vez. O que falhar continua na fila.
async function sincronizar() {
  if (!app.url || enviando) return;
  const lote = app.fila.slice(0, 20), enviados = enviando = new Set(lote.map(o => o.id));
  topo();
  let r;
  try { r = await chamar(app.url, app.codigo, lote); } catch { r = { erro: 'rede' }; }
  enviando = null;
  situacao = r.erro || '';
  if (r.estado) {
    guardar({ estado: r.estado, fotos: { ...app.fotos, ...r.fotos }, fila: app.fila.filter(o => !enviados.has(o.id)) });
    if (r.recusadas.length) avisar(r.recusadas[0]);
  }
  if (tela === 'ligar' || $('#janela').open || document.activeElement.matches('input')) topo(); else desenhar();
  if (r.estado && app.fila.length) sincronizar();
}

// ---------- telas ----------
let relogio;
function avisar(texto, desfaz) {
  clearTimeout(relogio);
  const t = $('#toast');
  t.hidden = false;
  t.innerHTML = `<span>${esc(texto)}</span>`;
  if (desfaz) {
    const b = document.createElement('button');
    b.textContent = 'Desfazer';
    b.onclick = () => { t.hidden = true; desfaz(); };
    t.append(b);
  }
  relogio = setTimeout(() => { t.hidden = true; }, 6000);
}

function ligacao() {
  const n = app.fila.length, faltam = n ? `, ${n} para enviar` : '';
  const [texto, alerta] = situacao === 'codigo' ? ['Código não confere', true]
    : enviando ? [n ? 'Salvando…' : 'Atualizando…', false]
    : situacao === 'rede' ? ['Sem ligação' + faltam, true]
    : situacao ? ['A planilha não respondeu' + faltam, true]
    : n ? [`${n} para enviar`, true] : ['Salvo na planilha', false];
  return `<button class="ligacao${alerta ? ' alerta' : ''}" data-acao="ligacao">${texto}</button>`;
}

function topo() {
  const h = $('#topo');
  h.className = '';
  $('#abas').hidden = !app.estado || !app.nome;
  if (!app.estado) { h.innerHTML = '<div class="resta">Meus gastos</div>'; return; }
  if (tela !== 'ligar' && pessoal()) h.className = 'pessoal';
  const noMes = tela === 'mes', m = noMes ? mes : mesAtual();
  const nome = noMes
    ? `<div class="troca"><button data-ir="-1" aria-label="Mês anterior"${m ? '' : ' disabled'}>‹</button>${MESES[m]}<button data-ir="1" aria-label="Próximo mês"${m < 11 ? '' : ' disabled'}>›</button></div>`
    : { inicio: 1, gastar: 1 }[tela] ? '' : `<b>${{ ano: `Resumo de ${anoAtual()}`, investir: fala('Nosso futuro', 'Meu futuro'), ligar: 'Ligação' }[tela] || `<button class="volta" data-tela="${tela === 'divisao' ? 'inicio' : 'divisao'}"><span aria-hidden="true">‹</span> ${tela === 'divisao' ? `Divisão de ${nomeMes(m)}` : fala('O nosso combinado', 'As minhas porcentagens')}</button>`}</b>`;
  let corpo = '';
  if (tela === 'gastar' || tela === 'inicio' || noMes) {
    const e = visto(), r = resumo(e, m);
    if (r.sobra < 0 && r.salario) h.className = 'negativo';
    const doMes = noMes ? '' : ` ${nomeMes(m)}`;
    if (!r.salario) {
      corpo = `<div class="pergunta">Quanto ${fala('vocês ganham', 'você ganha')} em ${nomeMes(m)}?</div><button class="acao clara" data-acao="salario">Colocar meu salário</button>`;
    } else {
      const base = Math.max(r.salario, r.gastos + r.investido);
      // a marca de hoje: o que é certo (contas fixas e parcelas) já entra inteiro; só o resto anda com os dias
      const d = new Date(), c = contasDoMes(e, m), livre = Math.max(0, base - c.pagas - c.falta);
      const ponto = (c.pagas + livre * d.getDate() / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) / base * 100;
      const hojeNaRegua = m === mesAtual() ? `<i class="hoje" style="left:${ponto}%"></i><span style="left:${Math.min(94, Math.max(6, ponto))}%">hoje</span>` : '';
      corpo = `<div class="titulo"><span>${r.sobra < 0 ? `Passou do salário${doMes && ` de${doMes}`} em` : m === mesAtual() ? `Ainda resta${doMes && ` em${doMes}`}` : 'Sobrou'}</span>${tela === 'gastar' ? '' : '<button data-acao="salario">Mudar salário</button>'}</div><div class="resta">${reais(Math.abs(r.sobra))}</div>
        <div class="regua" role="img" aria-label="Gastos: ${pct(r.gastos, r.salario)} do salário. Guardado: ${pct(r.investido, r.salario)}.">
        <i class="g" style="width:${larguras[0]}%"></i><i class="v" style="left:${larguras[0]}%;width:${larguras[1]}%"></i>${hojeNaRegua}</div>`;
      larguras = [r.gastos / base * 100, r.investido / base * 100];
    }
    if (noMes && (r.salario || r.gastos || r.investido)) corpo += `<div class="numeros">
      ${r.salario ? `<button data-acao="salario" aria-label="${fala('Salário de vocês dois', 'Seu salário')}: ${reais(r.salario)}. Tocar para mudar"><span>Salário <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.500 4.500l3 3L8 19z"/></svg></span><b>${semCifrao(r.salario)}</b></button>` : ''}
      <div><span><i class="g"></i>Gastos${r.salario ? `, ${Math.round(r.gastos / r.salario * 100)}%` : ''}</span><b>${semCifrao(r.gastos)}</b></div>
      <div><span><i class="v"></i>Guardado</span><b>${semCifrao(r.investido)}</b></div></div>`;
  }
  if (tela === 'divisao') corpo = `<div>${fala('Salário de vocês', 'Seu salário')}: ${reais(visto().meses[m].salario)}</div>`;
  if (tela === 'combinado') corpo = `<div>${fala('Vale para os dois celulares', 'Vale só para o seu modo Pessoal')}</div>`;
  if (tela === 'investir') {
    const r = rendimento(visto())[mesAtual()];
    corpo = `<div>${fala('Já guardamos', 'Já guardei')}</div><div class="resta">${reais(r.saldo)}</div>${r.juros >= 1 ? `<div class="juros">${reais(r.juros)} vieram dos juros.</div>` : ''}`;
  }
  h.innerHTML = tela === 'ligar' ? `<div class="cabeca">${nome}${ligacao()}</div>`
    : `<div class="cabeca"><div class="modos" role="group" aria-label="De quem são os números">${[['pessoal', 'Pessoal'], ['casal', 'Casal']].map(([k, n]) => `<button data-modo="${k}" aria-pressed="${(k === 'pessoal') === pessoal()}">${n}</button>`).join('')}</div>${ligacao()}</div>${nome}${corpo}`;
  const g = h.querySelector('.regua .g'), v = h.querySelector('.regua .v');
  if (g) {
    g.getBoundingClientRect(); // desenha a largura antiga antes, para a régua crescer até a nova
    g.style.width = v.style.left = larguras[0] + '%';
    v.style.width = larguras[1] + '%';
  }
}

const barra = (nome, valor, maior, cor) => `<div class="barra"><div><span>${nome}</span><strong>${reais(valor)}</strong></div><u><i style="width:${valor / maior * 100}%${cor ? `;background:${cor}` : ''}"></i></u></div>`;

// Cada pessoa tem sempre a mesma cor nos dois celulares: vale a ordem alfabética dos nomes.
function pessoas() {
  const e = tudo(), nomes = [...new Set([app.nome, ...[e.dezembro, ...e.meses].filter(Boolean).flatMap(m => m.gastos.map(g => g[4]))])].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const inicial = n => n[0].toUpperCase();
  return Object.fromEntries(nomes.map((n, i) => [n, { cor: `var(--pessoa${i % 3})`, letra: nomes.some(o => o !== n && inicial(o) === inicial(n)) ? inicial(n) + n.slice(1, 2) : inicial(n) }]));
}
const bolinha = (nome, p) => `<i class="bolinha" role="img" aria-label="${esc(nome || 'Sem nome')}" style="background:${p ? p.cor : 'var(--suave)'}">${p ? esc(p.letra) : '?'}</i>`;

// Do primeiro mês com movimento até hoje (ou até o último, se já houver parcelas adiante).
const comMovimento = v => { const cheios = [mesAtual(), ...v.flatMap((x, i) => x ? [i] : [])]; return [Math.min(...cheios), Math.max(...cheios)]; };

// series = [[nome, cor, valor de cada mês]], empilhadas. Os números do mês tocado aparecem na legenda.
function colunas(series, frase) {
  const total = MESES.map((_, i) => series.reduce((t, s) => t + s[2][i], 0)), maior = Math.max(...total);
  if (!maior) return '';
  const casa = 10 ** Math.floor(Math.log10(maior)), teto = [1, 2, 4, 5, 10].map(n => n * casa).find(n => n >= maior);
  const legenda = series.map(([n, cor, v]) => `<span><i class="chave" style="background:var(${cor})"></i>${n} ${reais(v[marcado])}</span>`).join('');
  const grade = [1, .5, 0].map(p => `<hr style="bottom:${p * 100}%">${p ? `<em style="top:${(1 - p) * 100}%">R$ ${inteiro(teto * p)}</em>` : ''}`).join('');
  const [de, ate] = comMovimento(total);
  const meses = MESES.map((m, i) => i < de || i > ate ? '' : `<button data-marcar="${i}" aria-pressed="${i === marcado}" aria-label="${m}: ${series.map(s => `${s[0]} ${reais(s[2][i])}`).join(', ')}">${
    series.filter(s => s[2][i] > 0).map(s => `<i style="height:${s[2][i] / teto * 100}%;background:var(${s[1]})"></i>`).join('')}<span>${m.slice(0, 3)}</span></button>`).join('');
  return `<div class="leitura" aria-live="polite"><b>${MESES[marcado]}: ${frase(marcado)}</b>${legenda}</div><div class="grafico">${grade}${meses}</div>`;
}

// A foto começa em preto e branco e ganha cor conforme o dinheiro chega.
function foto([, , , , , f], parte) {
  const src = app.fotos[f], imagem = classe => src ? `<img class="${classe}" src="${esc(src)}" alt="">` : `<i class="${classe} semfoto">✨</i>`;
  return `<span class="quadro">${parte < 100 ? imagem('cinza') : ''}<span class="cor" style="clip-path:inset(0 ${100 - parte}% 0 0)">${imagem('')}</span>${parte > 0 && parte < 100 ? `<i class="ponta" style="left:${parte}%"></i>` : ''}</span>`;
}
const porcento = ({ sonho, tem }) => sonho[4] ? 100 : Math.floor(tem / sonho[2] * 100);
function quando({ falta, ate }, porMes) { // acima de 5 anos a data só desanima
  const n = falta && porMes ? Math.ceil(ate / porMes) : 0, m = mesAtual() + n;
  return n && n <= 60 ? `chega em ${nomeMes(m % 12)} de ${anoAtual() + Math.floor(m / 12)}` : '';
}
function sonhoGrande(s, porMes) {
  const { sonho, tem, falta } = s, [chave, nome, valor, prioridade, , f] = sonho, parte = porcento(s), data = quando(s, porMes), passo = [25, 50, 75].find(p => p > parte);
  return `<button class="grupo sonho" data-sonho="${esc(chave)}"><span class="moldura">${foto(sonho, parte)}${app.fotos[f] ? '' : '<span class="colocar">Colocar foto</span>'}<b>${parte}%</b></span>
    <span class="nome"><strong>${esc(nome)}</strong><strong>${reais(valor)}</strong></span><small>${PRIORIDADES[prioridade][1]}. ${falta ? `Faltam ${reais(falta)}.` : 'Dinheiro completo. Já dá para comprar!'}</small>${
    data ? `<small class="ritmo">${fala('No ritmo de vocês', 'No seu ritmo')}, ${data}.</small>` : ''}${falta && passo ? `<small>Próximo passo: ${passo}%, faltam ${reais(Math.ceil(valor * passo / 100) - tem)}.</small>` : ''}</button>`;
}
function sonhoLinha(s, porMes) {
  const { sonho, falta } = s, [chave, nome, valor, prioridade, comprado] = sonho, data = quando(s, porMes);
  return `<button class="linha sonhinho" data-sonho="${esc(chave)}">${foto(sonho, porcento(s))}<span>${esc(nome)}<small>${comprado ? 'Comprado' : falta ? [PRIORIDADES[prioridade][1], data].filter(Boolean).join(', ') : 'Já dá para comprar!'}</small></span><strong>${reais(valor)}${comprado ? '' : `<small>${porcento(s)}%</small>`}</strong></button>`;
}

// Mês que acabou: quanto sobrou, o que mudou e o convite para mandar a sobra a um sonho.
function fechamento(e, m) {
  if (m < 0 && !e.dezembro) return '';
  const r = resumo(e, m), mudou = maiorMudanca(e, m), sonho = completarSonhos(e, mesAtual()).find(s => s.falta && !s.sonho[4]);
  if (!r.salario) return '';
  return `<section class="fechou"><h2>${MESES[(m + 12) % 12]} fechou</h2>
    <p>${r.sobra > 0 ? `Sobraram <b>${reais(r.sobra)}</b>.` : r.sobra < 0 ? `Os gastos passaram <b>${reais(-r.sobra)}</b> do salário.` : 'Todo o dinheiro teve um destino.'}
    ${mudou && mudou[1] ? `O que mais mudou foi ${esc(mudou[0])}: ${reais(Math.abs(mudou[1]))} a ${mudou[1] > 0 ? 'mais' : 'menos'} que em ${nomeMes(m - 1)}.` : ''}</p>
    ${r.sobra > 0 ? `<button class="acao" data-sobra="${m}">${sonho ? `Mandar para: ${esc(sonho.sonho[1])}` : 'Guardar esse dinheiro'}</button>` : ''}
    <p class="nota">${fala('Para conversarem', 'Para pensar')}: o que valeu a pena gastar em ${nomeMes(m)}?</p></section>`;
}

function contasFixas(e, r) {
  const c = contasDoMes(e, mes), dHoje = new Date().getDate(), pagas = c.itens.filter(x => !x.aberta);
  const linha = ({ conta: [chave, nome, valor, , d, quem], paga, aberta }) => `<div class="linha"><button class="abre" data-conta="${esc(chave)}">${esc(nome)}<small${aberta && d < dHoje ? ' class="vermelho"' : ''}>${reais(valor)}, ${aberta && d < dHoje ? 'venceu' : 'vence'} dia ${d}${quem && !e.dono ? `, de ${esc(quem)}` : ''}</small></button>${
    !aberta && paga < 0 ? '<span class="paga">✓ paga no Casal</span>' : aberta ? `<button class="pagar" data-pagar="${esc(chave)}" aria-label="Paguei: ${esc(nome)}">Paguei</button>` : `<button class="paga" data-gasto="${paga}" aria-label="${esc(nome)} paga. Tocar para mudar">✓ ${reais(e.meses[mes].gastos[paga][3])}</button>`}</div>`;
  return `<h2>${c.falta ? 'Falta pagar' : 'Contas fixas'}${c.falta ? `<small>${reais(c.falta)}</small>` : ''}</h2>
    ${c.itens.length ? c.falta ? r.salario && r.sobra >= c.falta ? `<p class="nota">Depois delas, restam ${reais(r.sobra - c.falta)}.</p>` : '' : '<p class="nota">Tudo pago neste mês.</p>' : `<p class="nota">${fala('Aluguel, internet, escola', 'Celular, academia, faculdade')}: cadastre uma vez e, todo mês, é só tocar em Paguei.${fala('', ' As contas dos dois ficam no modo Casal.')}</p>`}
    <div class="grupo">${c.itens.filter(x => x.aberta).map(linha).join('')}
    ${pagas.length ? `<details><summary>Já pagas (${pagas.length})</summary>${pagas.map(linha).join('')}</details>` : ''}
    <button class="mais" data-acao="conta">Nova conta fixa</button></div>`;
}

const nomeDia = d => {
  if (!d) return 'Sem data';
  const [a, m, n] = d.split('-').map(Number), distancia = Math.round((new Date(...hoje().split('-').map((x, i) => i === 1 ? x - 1 : Number(x))) - new Date(a, m - 1, n)) / 864e5);
  return distancia === 0 ? 'Hoje' : distancia === 1 ? 'Ontem' : `${SEMANA[new Date(a, m - 1, n).getDay()]}, ${m === mes + 1 ? n : dia(d)}`;
};
function listaDeGastos(e, r) {
  const dias = porDia(e.meses[mes].gastos, filtro), gente = pessoas(), total = filtro ? (r.categorias.find(c => c[0] === filtro) || [0, 0])[1] : 0;
  return `${filtro ? `<h2>Gastos em ${esc(filtro)}<small>${reais(total)}</small></h2>${r.salario ? `<p class="nota">${pct(total, r.salario)} do salário.</p>` : ''}<button class="acao leve" data-filtro="">Ver todos os gastos</button>` : ''}
    ${dias.length ? '' : `<p class="nota">Nenhum gasto ${filtro ? `em ${esc(filtro)}` : `em ${nomeMes(mes)}`}. Anote na tela Gastar.</p>`}
    ${dias.map(([d, soma, itens]) => `<h2>${nomeDia(d)}<small>${reais(soma)}</small></h2><div class="grupo">${itens.map(([g, i]) => `<button class="linha gasto" data-gasto="${i}"><i aria-hidden="true">${icone(g[2])}</i><span>${esc(g[1] || g[2] || 'Sem nome')}${g[1] ? `<small>${esc(g[2] || 'Sem categoria')}</small>` : ''}</span><strong>${reais(g[3])}</strong>${e.dono ? '' : bolinha(g[4], gente[g[4]])}</button>`).join('')}</div>`).join('')}
    ${dias.length ? '<p class="nota">Toque em um gasto para repetir, mudar ou apagar.</p>' : ''}`;
}

// ---------- divisão do salário: vocês x sugerido ----------
const GRUPOS = [['Essencial', '--gasto', 'Casa, contas, mercado, transporte, saúde, estudo e dívidas.'], ['Lazer e vontades', '--vontade', 'Restaurante, passeio, roupas e assinaturas.'], ['Nosso futuro', '--investe', 'Reserva e sonhos.']];
function grupo(e, g, i, salario, detalhe) {
  const [nome, cor] = GRUPOS[i], passou = g.valor - g.meta, futuro = i === 2, dito = !e.combinado ? 'sugerido' : fala('combinado', 'sua meta:');
  const recado = futuro ? (g.meta && passou >= 0 ? 'Meta batida!' : detalhe && `Faltam ${reais(-passou)}.`) : passou > 0 ? `Passou ${reais(passou)}.` : detalhe && `Ainda cabem ${reais(-passou)}${g.falta ? `, e faltam ${reais(g.falta)} de contas a pagar` : ''}.`;
  return `<span class="meta"><span><b>${futuro ? fala(nome, 'Meu futuro') : nome}</b><span><b>R$ ${inteiro(g.valor)}</b> de R$ ${inteiro(g.meta)}</span></span>
    <u aria-hidden="true"><i style="width:${g.valor ? passou > 0 && !futuro ? g.meta / g.valor * 100 : Math.min(100, g.valor / g.meta * 100) : 0}%;background:var(${cor})"></i>${!futuro && passou > 0 ? '<i class="passou"></i>' : ''}</u>
    <small>${Math.round(g.valor / salario * 100)}% do salário, ${dito} ${futuro ? 'pelo menos' : 'até'} ${g.parte}%.</small>${recado ? `<small class="recadinho${!futuro && passou > 0 ? ' vermelho' : ''}">${recado}</small>` : ''}</span>`;
}
const semSalario = () => `<p class="nota">${fala('Coloquem o salário do mês para comparar a divisão de vocês com a sugerida.', 'Coloque o seu salário do mês para comparar a sua divisão com a sugerida.')}</p>`;

const TELAS = {
  inicio: () => {
    const e = visto(), m = mesAtual(), r = resumo(e, m), gente = pessoas(), falta = contasDoMes(e, m).itens.filter(x => x.aberta).map(x => x.conta);
    const s = completarSonhos(e, m).find(x => x.falta && !x.sonho[4]), porMes = ritmo(e, m);
    const linha = (nome, valor) => `<span class="par"><span>${nome}</span><b>${inteiro(valor)}</b></span>`;
    // um botão por grupo, para o leitor de tela falar um de cada vez
    return `<button class="acao primeira" data-tela="gastar">Anotar gasto</button>
      <h2>${fala('Vocês', 'Você')} x ${!e.combinado ? 'sugerido' : fala('combinado', 'sua meta')}</h2>
      ${r.salario ? `<div class="grupo metas">${divisao(e, m).map((g, i) => `<button data-tela="divisao">${grupo(e, g, i, r.salario)}</button>`).join('')}</div>` : semSalario()}
      <div class="duas"><button class="grupo" data-tela="mes"><small>${fala('Quem gastou', 'Onde mais gastei')}</small>${(e.dono ? r.categorias.slice(0, 3).map(([c, v]) => linha(esc(c), v)) : r.pessoas.slice(0, 3).sort((a, b) => a[0].localeCompare(b[0])).map(([p, v]) => linha(`${bolinha(p, gente[p])} ${esc(p)}`, v))).join('') || '<span class="par">Nenhum gasto ainda</span>'}</button>
      <button class="grupo" data-tela="mes"><small>Falta pagar</small>${falta.slice(0, 3).map(c => linha(`${esc(c[1])}, dia ${c[4]}`, c[2])).join('') || `<span class="par">${e.contas.length ? 'Tudo pago neste mês' : 'Cadastrar contas fixas'}</span>`}${falta.length > 3 ? `<span class="par">e mais ${falta.length - 3}</span>` : ''}</button></div>
      ${s ? `<button class="grupo linha sonhinho" data-tela="investir">${foto(s.sonho, porcento(s))}<span>${esc(s.sonho[1])}<small>${['O próximo sonho', quando(s, porMes)].filter(Boolean).join(', ')}</small></span><strong>${porcento(s)}%</strong></button>`
        : `<button class="grupo linha" data-tela="investir"><span>${fala('Nosso futuro', 'Meu futuro')}<small>${e.sonhos.length ? 'Todos os sonhos estão completos' : fala('Cadastrem o primeiro sonho', 'Cadastre o seu primeiro sonho')}</small></span><strong>›</strong></button>`}`;
  },

  divisao: () => {
    const e = visto(), m = mesAtual(), r = resumo(e, m);
    if (!r.salario) return `${semSalario()}<button class="acao" data-acao="salario">Colocar meu salário</button>`;
    return `${divisao(e, m).map((g, i) => `<div class="grupo metas">${grupo(e, g, i, r.salario, true)}${g.categorias.map(([c, v]) => `<button class="linha gasto" data-filtro="${esc(c)}"><i aria-hidden="true">${icone(c)}</i><span>${esc(c)}${REFERENCIA[c] ? `<small>referência: até ${REFERENCIA[c]}% do salário</small>` : ''}</span><strong>R$ ${inteiro(v)}<small>${pct(v, r.salario)}</small></strong></button>`).join('')}</div>`).join('')}
      <button class="acao leve" data-tela="combinado">Mudar as porcentagens</button>`;
  },

  combinado: () => {
    const e = visto(), s = e.meses[mesAtual()].salario;
    rascunho ||= [...combinado(e)];
    const total = soma(rascunho.map(x => [x]), 0);
    return `<p class="nota">A sugestão é um ponto de partida. ${fala('Combinem o que cabe na vida de vocês.', 'Escolha o que cabe na sua vida.')}</p>
      ${GRUPOS.map(([n, cor, inclui], i) => [i === 2 ? fala(n, 'Meu futuro') : n, cor, inclui]).map(([nome, cor, inclui], i) => `<div class="grupo passo"><div><b><i class="chave" style="background:var(${cor})"></i>${nome}</b><button data-passo="${i},-5" aria-label="Diminuir ${nome}"${rascunho[i] ? '' : ' disabled'}>−</button><strong>${rascunho[i]}%</strong><button data-passo="${i},5" aria-label="Aumentar ${nome}"${rascunho[i] < 100 ? '' : ' disabled'}>+</button></div>
        <small>${s ? `<b>${reais(s * rascunho[i] / 100)}</b> por mês. ` : ''}${inclui}</small></div>`).join('')}
      <p class="total${total === 100 ? '' : ' vermelho'}" role="status">Total: ${total}%${total === 100 ? '' : total < 100 ? `. Faltam ${100 - total}%` : `. ${fala('Tirem', 'Tire')} ${total - 100}%`}</p>
      <button class="acao" data-acao="combinar"${total === 100 ? '' : ' disabled'}>${fala('Salvar combinado', 'Salvar porcentagens')}</button>
      <button class="acao leve" data-acao="sugestao">Voltar para a sugestão</button>
      <details class="ajuda"><summary>De onde vem a sugestão</summary><p class="nota">É a regra 50-30-20, criada nos Estados Unidos e muito citada no Brasil. Ela vale sobre o salário que cai na conta. O Banco Central e a CVM não indicam uma porcentagem certa.</p><p class="nota">Com o orçamento apertado, há quem adapte para 60-25-15 ou 70-20-10. ${fala('Comecem com o que dá e aumentem', 'Comece com o que dá e aumente')} o futuro aos poucos.</p></details>`;
  },

  ligar: () => {
    const instalado = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    return `${instalado ? '' : '<div class="recado"><b>Primeiro, coloque o app na tela do iPhone.</b><br>No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”. Abra pelo ícone e continue por lá.</div>'}
      ${app.estado && !app.nome ? '<div class="recado"><b>Agora o app separa os gastos por pessoa.</b><br>Coloque o seu nome e toque em Ligar.</div>' : ''}
      <h2>Ligar à planilha de vocês</h2><p class="nota">Só precisa fazer isto uma vez em cada celular. Os dois usam o mesmo endereço e o mesmo código.</p>
      <form id="ligar"><label>Seu nome<input class="campo" name="nome" maxlength="30" autocomplete="given-name" placeholder="Para saber quem gastou" value="${esc(app.nome)}"></label>
      <label>Endereço do app da Web<input class="campo" name="url" type="url" autocomplete="off" autocapitalize="off" placeholder="https://script.google.com/…/exec" value="${esc(app.url)}"></label>
      <label>Código do app<input class="campo" name="codigo" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(app.codigo)}"></label>
      <p class="erro" role="alert"></p><button class="acao">Ligar à planilha</button></form>
      ${app.estado && app.nome ? '<button class="acao leve" data-tela="inicio">Voltar</button>' : ''}`;
  },

  gastar: () => `<div id="gastar"><div class="valor" id="valor" aria-live="polite"></div>
    <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '00', 0, '⌫'].map(k => `<button data-tecla="${k}"${k === '⌫' ? ' aria-label="Apagar"' : ''}>${k}</button>`).join('')}</div>
    <div class="junto"><input class="campo" id="desc" maxlength="60" autocomplete="off" enterkeyhint="done" aria-label="O que foi? (opcional)" placeholder="O que foi? (opcional)" value="${esc(descricao)}">
    <select class="campo" id="vezes" aria-label="Em quantas vezes?">${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}"${i + 1 === vezes ? ' selected' : ''}>${i ? `${i + 1} vezes` : 'À vista'}</option>`).join('')}</select></div>
    <div class="nota" style="margin:0">Toque na categoria para salvar</div>
    <div class="cats">${app.estado.categorias.map(c => `<button data-cat="${esc(c)}"><b aria-hidden="true">${icone(c)}</b>${esc(c)}</button>`).join('')}</div></div>`,

  mes: () => {
    const e = visto(), r = resumo(e, mes), s = r.salario, parteFuturo = combinado(e)[2] / 100, meta = Math.round(s * parteFuturo), agora = mes === mesAtual();
    const aviso = !s ? '' : r.sobra < 0 ? 'Os gastos e o dinheiro guardado passaram do salário.' : r.gastos > s * (1 - parteFuturo) ? 'Os gastos já entraram na parte que era para o futuro.' : '';
    const abas = `${app.estado.ano || enviando ? '' : '<div class="recado ruim">Falta colar o código novo na planilha e publicar a Nova versão.</div>'}
      <div class="partes">${[['resumo', 'Resumo'], ['gastos', 'Gastos']].map(([k, n]) => `<button data-parte="${k}" aria-pressed="${parte === k}">${n}</button>`).join('')}</div>`;
    if (parte === 'gastos') return abas + listaDeGastos(e, r);
    const fechou = !agora ? (mes < mesAtual() ? fechamento(e, mes) : '') : new Date().getDate() <= 10 ? fechamento(e, mes - 1) : '';
    const cats = todas || r.categorias.length <= 4 ? r.categorias : r.categorias.slice(0, 3), gente = pessoas();
    return `${abas}${aviso ? `<div class="recado ruim">${aviso}</div>` : ''}${fechou}
      ${agora ? contasFixas(e, r) : ''}
      ${r.categorias.length ? `<h2>Para onde foi o dinheiro</h2><div class="grupo">${cats.map(([c, v]) => `<button class="toca" data-filtro="${esc(c)}"><i aria-hidden="true">${icone(c)}</i>${barra(esc(c), v, r.categorias[0][1])}</button>`).join('')}
        ${r.categorias.length > 4 ? `<button class="mais" data-acao="todas">${todas ? 'Ver só as maiores' : `Ver as ${r.categorias.length} categorias`}</button>` : ''}</div>`
        : `<p class="nota">Nenhum gasto em ${nomeMes(mes)}. Anote o primeiro na tela Gastar.</p>`}
      ${r.pessoas.length && !e.dono ? `<h2>Quem gastou</h2><div class="grupo">${r.pessoas.map(([p, v]) => `<div class="toca">${bolinha(p, gente[p])}${barra(`${esc(p)}, ${pct(v, r.gastos)}`, v, r.pessoas[0][1], gente[p] ? gente[p].cor : 'var(--suave)')}</div>`).join('')}</div>` : ''}
      ${meta ? `<h2>Meta: guardar ${pct(parteFuturo, 1)} do salário</h2><div class="grupo folga"><div class="medidor"><i style="width:${Math.min(100, r.investido / meta * 100)}%"></i></div>
        <p class="nota">${r.investido < meta ? `Faltam ${reais(meta - r.investido)} para chegar a ${reais(meta)}.` : `Meta batida: ${fala('vocês guardaram', 'você guardou')} ${reais(r.investido)}, e a meta era ${reais(meta)}.`}</p></div>` : ''}
      ${s && agora ? `<details class="ajuda"><summary>Como ler a régua lá de cima</summary><p class="nota">Branco é o que ${fala('vocês gastaram', 'você gastou')} e verde é o que ${fala('guardaram', 'guardou')}. Se o branco passou da linha amarela de hoje, o dinheiro está indo rápido demais.${e.contas.length ? ' A linha já conta as contas fixas e as parcelas.' : ''}</p></details>` : ''}`;
  },

  ano: () => {
    const e = visto(), rs = MESES.map((_, i) => resumo(e, i)).map(r => r.salario ? r : { ...r, sobra: 0 }), campos = ['salario', 'gastos', 'investido', 'sobra'];
    const celulas = r => campos.map(k => `<td${r[k] < 0 ? ' class="vermelho"' : ''}>${r[k] ? inteiro(r[k]) : '–'}</td>`).join('');
    const total = Object.fromEntries(campos.map(k => [k, rs.reduce((t, r) => t + r[k], 0)]));
    const grafico = colunas([['Gastos', '--gasto', rs.map(r => r.gastos)], ['Guardado', '--investe', rs.map(r => r.investido)]],
      i => rs[i].salario ? `${rs[i].sobra < 0 ? 'faltou' : 'sobrou'} ${reais(Math.abs(rs[i].sobra))}` : 'sem salário anotado');
    const [de, ate] = comMovimento(rs.map(r => r.salario + r.gastos + r.investido));
    return `<h2>Para onde vai o salário</h2><p class="nota">${grafico ? 'Toque em um mês para ver os números.' : 'O gráfico aparece quando você anotar o primeiro gasto.'}</p>${grafico ? `<div class="grupo folga">${grafico}</div>` : ''}
      <h2>Mês a mês</h2><p class="nota">Em reais, sem os centavos.${de ? ` Começa em ${nomeMes(de)}, o primeiro mês com anotação.` : ''}</p>
      <div class="grupo"><table><thead><tr><th scope="col">Mês</th><th scope="col">Salário</th><th scope="col">Gastos</th><th scope="col">Guardado</th><th scope="col">Sobrou</th></tr></thead>
      <tbody>${rs.map((r, i) => i < de || i > ate ? '' : `<tr><th scope="row">${MESES[i].slice(0, 3)}</th>${celulas(r)}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th>${celulas(total)}</tr></tfoot></table></div>
      ${e.guardado.length || e.dezembro ? `<p class="nota" style="margin-top:14px">Os meses de ${e.ano - 1} estão na planilha “Gastos ${e.ano - 1}”, no Google Drive.</p>` : ''}
      <button class="acao leve" data-tela="ligar" style="margin-top:28px">Ligação com a planilha</button>`;
  },

  investir: () => {
    const e = visto(), r = rendimento(e), fim = r[11];
    const todos = e.meses.flatMap((m, k) => m.investimentos.map((x, i) => [x, k, i])).reverse(), itens = todos.filter(([x]) => nomeIgual(x[4] || '', e.dono));
    const deCadaUm = soma(todos.map(t => t[0]), 2) - soma(itens.map(t => t[0]), 2);
    const sonhos = completarSonhos(e, mesAtual()), porMes = ritmo(e, mesAtual());
    const juntando = sonhos.filter(x => !x.sonho[4]), comprados = sonhos.filter(x => x.sonho[4]), grande = juntando.find(x => x.falta) || juntando[0], outros = juntando.filter(x => x !== grande);
    const linhas = lista => `<div class="grupo">${lista.map(s => sonhoLinha(s, porMes)).join('')}</div>`;
    return `${grande ? `<h2>${grande.falta ? 'O próximo sonho' : 'Sonho completo'}</h2>${sonhoGrande(grande, porMes)}` : fala('<h2>Nossos sonhos</h2><p class="nota">Cadastrem algo que vocês querem: uma viagem, a geladeira nova, a entrada da casa. A foto vai ganhando cor conforme vocês guardam.</p>', '<h2>Meus sonhos</h2><p class="nota">Cadastre algo que você quer só para você: um curso, um celular, uma bicicleta. A foto vai ganhando cor conforme você guarda.</p>')}
      <div class="dupla"><button class="acao" data-acao="investir">Guardar dinheiro</button><button class="acao leve" data-acao="sonho">Novo sonho</button></div>
      ${outros.length ? `<h2>Os outros sonhos</h2>${linhas(outros)}` : ''}
      ${porMes && juntando.some(x => x.falta) ? `<p class="nota">${fala('O ritmo de vocês', 'O seu ritmo')} é de ${reais(porMes)} por mês, sem contar os juros. O dinheiro completa primeiro os essenciais.</p>` : ''}
      ${comprados.length ? `<h2>${fala('Já conquistamos', 'Já conquistei')}</h2>${linhas(comprados)}` : ''}
      ${fim.saldo ? `<h2>Até o fim do ano</h2><p class="nota">Sem resgatar nada, ${fala('vocês chegam', 'você chega')} a dezembro com ${reais(fim.saldo)}. Toque em um mês para ver os números.</p><div class="grupo folga">${
        colunas([[fala('Vocês colocaram', 'Você colocou'), '--investe', r.map(x => x.investido)], ['Juros', '--juros', r.map(x => x.juros)]], i => reais(r[i].saldo))}</div>` : ''}
      <h2>Dinheiro guardado</h2>
      ${deCadaUm && !e.dono ? `<p class="nota">Neste ano, vocês também guardaram ${reais(deCadaUm)} para os sonhos de cada um. Esse dinheiro fica no modo Pessoal.</p>` : ''}
      ${itens.length ? '' : '<p class="nota">Nada guardado neste ano ainda.</p>'}
      ${itens.length || e.guardado.length ? `<div class="grupo">${itens.map(([x, k, i]) => `<button class="linha" data-investimento="${k}-${i}"><span>${esc(x[1] || 'Sem nome')}<small>${dia(x[0])}, ${x[3].toLocaleString('pt-BR')}% ao ano</small></span><strong>${reais(x[2])}<small>rende ${reais(rendePorMes(x))} por mês</small></strong></button>`).join('')}
      ${e.guardado.map(([onde, , vale, taxa]) => `<div class="linha"><span>${esc(onde || 'Sem nome')}<small>Guardado até o fim de ${e.ano - 1}, ${taxa.toLocaleString('pt-BR')}% ao ano</small></span><strong>${reais(vale)}</strong></div>`).join('')}</div>` : ''}
      <p class="nota">Os juros são uma estimativa, com juros sobre juros. Não desconta imposto nem taxas, e cada valor começa a render no mês seguinte.</p>`;
  },
};

function mostrarValor() {
  const v = $('#valor');
  if (v) { v.textContent = reais(digitado); v.classList.toggle('zero', !digitado); }
}
function desenhar() {
  if (!app.estado || !app.nome) tela = 'ligar';
  topo();
  $('#tela').innerHTML = TELAS[tela]();
  mostrarValor();
  document.querySelectorAll('#abas button').forEach(b => b.dataset.tela === (tela === 'divisao' || tela === 'combinado' ? 'inicio' : tela) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  festejar();
}

// Sonho que acabou de completar: uma comemoração em cada celular. A primeira vez só anota os que já estavam completos.
function festejar() {
  if (!app.estado || !app.nome) return;
  const e = tudo(), sonhos = ['', ...(temModos() ? [app.nome] : [])].flatMap(d => completarSonhos(vista(e, d), mesAtual())).filter(s => !s.falta), chaves = sonhos.map(s => s.sonho[0]), antes = app.completos;
  const novo = antes && sonhos.find(s => !s.sonho[4] && !antes.includes(s.sonho[0]));
  if (novo && (digitado || $('#janela').open)) return; // não interrompe quem está anotando: fica para a próxima vez
  if (String(antes) !== String(chaves) && !guardar({ completos: chaves })) return;
  if (!novo) return;
  const j = $('#janela'), [, nome, valor, , , , quem] = novo.sonho;
  j.innerHTML = `<div class="festa" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="left:${Math.random() * 100}%;animation-delay:${Math.random() * 700}ms;background:${['#2f8bff', '#5b2be0', '#ffd23f', '#1a8f5f'][i % 4]}"></i>`).join('')}</div>
    <h2>${quem ? 'Você conseguiu!' : 'Vocês conseguiram!'}</h2><span class="moldura">${foto(novo.sonho, 100)}</span><p class="festejo"><b>${esc(nome)}</b> já tem os ${reais(valor)} completos.</p>
    <p class="nota">Os juros são uma estimativa. ${quem ? 'Confira' : 'Confiram'} o saldo antes de comprar.</p><button class="acao">Ver ${quem ? 'meu' : 'nosso'} futuro</button>`;
  j.querySelector('.acao').onclick = () => { j.close(); modo = quem ? 'pessoal' : 'casal'; tela = 'investir'; desenhar(); $('#tela').scrollTop = 0; };
  $('#toast').hidden = true;
  j.showModal();
}

// ---------- ações ----------
function desfazer(op) {
  const aindaAqui = app.fila.some(o => o.id === op.id) && !(enviando && enviando.has(op.id));
  if (aindaAqui) guardar({ fila: app.fila.filter(o => o.id !== op.id) });
  else if (op.tipo === 'salario') lancar({ tipo: 'salario', mes: op.mes, ano: op.ano, quem: op.quem, soma: -op.soma, jaSomado: -(op.jaSomado || 0) });
  else lancar({ tipo: op.tipo, mes: op.mes, ano: op.ano, chave: op.chave, quem: op.quem, antes: op.novo, novo: op.antes });
  desenhar();
}
function combinar(novo) {
  if (!('combinado' in app.estado)) return avisar('Falta colar o código novo na planilha e publicar a Nova versão.');
  const antes = visto().combinado, ops = lancar({ tipo: 'combinado', mes: mesAtual(), ano: anoAtual(), quem: dono() || undefined, antes, novo });
  if (!ops) return;
  tela = 'inicio';
  desenhar(); $('#tela').scrollTop = 0;
  avisar(novo ? fala('Combinado salvo', 'Porcentagens salvas') : 'Voltou para a sugestão', () => desfazer(ops[0]));
}
function anotar(cat) {
  if (!digitado) return avisar('Digite o valor primeiro.');
  if (vezes > 1) return anotarParcelas(cat);
  gastar([hoje(), descricao.trim(), cat, digitado, app.nome]);
}
function gastar(novo, unico) {
  const ops = lancar({ tipo: 'gasto', mes: mesAtual(), novo, ...(unico ? { unico } : {}) });
  if (!ops) return false;
  digitado = 0; descricao = ''; vezes = 1;
  desenhar();
  avisar(`${reais(novo[3])} em ${unico ? novo[1] : novo[2] || 'Sem categoria'}`, () => desfazer(ops[0]));
  return true;
}
function anotarParcelas(cat) {
  if (codigoAntigo()) return;
  const valores = parcelar(digitado, vezes), nome = descricao.trim() || cat, n = vezes;
  if (!valores[n - 1]) return avisar('O valor é pequeno demais para dividir.');
  abrir(`${n} parcelas de ${reais(valores[n - 1])}`, [['inicio', `${esc(nome)}, ${reais(digitado)} no total. Quando é a primeira parcela?`, [['0', 'Neste mês'], ['1', 'No próximo mês']], '0']], f => {
    const ops = lancar(...valores.map((v, i) => { const data = somaMes(hoje(), i + Number(f.inicio)); return { tipo: 'gasto', mes: Number(data.slice(5, 7)) - 1, novo: [data, `${nome} (${i + 1}/${n})`, cat, v, app.nome] }; }));
    if (!ops) return FALHOU;
    digitado = 0; descricao = ''; vezes = 1;
    avisar(`${nome} em ${n} vezes`, () => ops.forEach(desfazer));
    return '';
  });
}
// Se a data foi para outro mês, o lançamento troca de aba na planilha.
function mudar(tipo, m, antes, novo) {
  const destino = Number(novo[0].slice(5, 7)) - 1, ano = Number(novo[0].slice(0, 4)), id = novoId();
  if (ano < Math.max(2026, anoAtual() - 1) || ano > anoAtual() + (tipo === 'gasto' ? 5 : 0)) return 'Confira o ano da data.';
  const ops = !antes || (destino === m && ano === anoAtual()) ? [{ tipo, mes: destino, antes, novo }]
    : [{ id, tipo, mes: destino, novo }, { tipo, mes: m, ano: anoAtual(), antes, depende: id }]; // só apaga o antigo se o novo entrou
  return lancar(...ops) ? '' : FALHOU;
}

// Janela única de edição: campos = [nome, rótulo, tipo, valor]; extra = [texto do botão, o que ele faz]
function abrir(titulo, campos, aoSalvar, apagar, extra) {
  const j = $('#janela');
  const tipos = { data: 'type="date" required', dinheiro: 'inputmode="numeric" autocomplete="off" data-dinheiro', taxa: 'inputmode="decimal" autocomplete="off" placeholder="Exemplo: 12,5"', texto: 'maxlength="60" autocomplete="off"' };
  const campo = ([nome, , tipo, v]) => Array.isArray(tipo) // lista de [valor, texto]
    ? `<select class="campo" name="${nome}">${tipo.map(([c, texto]) => `<option value="${esc(c)}"${c === v ? ' selected' : ''}>${esc(texto)}</option>`).join('')}</select>`
    : `<input class="campo" name="${nome}" ${tipos[tipo]} value="${esc(tipo === 'dinheiro' ? reais(v) : v)}">`;
  j.innerHTML = `<form><h2>${titulo}</h2>${campos.map(c => `<label>${c[1]}${campo(c)}</label>`).join('')}
    <p class="erro" role="alert"></p><button class="acao">Salvar</button>${extra ? `<button type="button" class="acao leve" data-extra>${extra[0]}</button>` : ''}<button type="button" class="acao leve" data-fechar>Cancelar</button>${apagar ? '<button type="button" class="acao apaga" data-apagar>Apagar</button>' : ''}</form>`;
  j.querySelectorAll('[data-dinheiro]').forEach(i => { i.oninput = () => { i.value = reais(centavos(i.value)); }; });
  j.querySelector('form').onsubmit = ev => {
    ev.preventDefault();
    const erro = aoSalvar(Object.fromEntries(new FormData(ev.target)));
    if (erro) j.querySelector('.erro').textContent = erro; else { j.close(); desenhar(); }
  };
  j.querySelector('[data-fechar]').onclick = () => { j.close(); desenhar(); };
  if (extra) j.querySelector('[data-extra]').onclick = () => { j.close(); extra[1](); };
  if (apagar) j.querySelector('[data-apagar]').onclick = () => {
    j.close();
    const ops = lancar(apagar);
    desenhar();
    if (ops) avisar('Apagado', () => desfazer(ops[0]));
  };
  j.showModal();
}
function abrirSalario() {
  const m = tela === 'mes' ? mes : mesAtual(), e = tudo().meses[m], com = temModos(), salarios = e.salarios || {}, eu = chaveDe(app.nome);
  const meu = com ? salarios[eu] || 0 : e.salario, semDono = com ? e.salario - comNome(e) : 0; // semDono = o que foi somado antes de o app separar por pessoa
  // no Casal dá para corrigir também o do outro e a parte sem nome: [rótulo, quanto, de quem]
  const outros = !com || pessoal() ? [] : Object.keys(salarios).filter(k => k !== eu).map(k => { const n = Object.keys(pessoas()).find(p => chaveDe(p) === k) || k; return [`Salário de ${esc(n)}`, salarios[k], n]; });
  if (meu && semDono > 0 && !pessoal()) outros.push(['Parte do total que está sem nome', semDono]);
  abrir(`Salário de ${nomeMes(m)}`, [['meu', com ? 'O seu salário' : 'Salário de vocês dois', 'dinheiro', meu],
    ...(!meu && semDono > 0 ? [['ja', `O total do casal já tem ${reais(semDono)} sem nome. O seu está aí dentro?`, [['1', 'Sim, já está nesse total'], ['', 'Não, é para somar']], '1']] : []),
    ...outros.map(([rotulo, valor], i) => ['outro' + i, rotulo, 'dinheiro', valor]),
    ...(meu ? [['extra', `Recebeu um extra? Ele soma ao ${com ? 'seu salário' : 'salário'}`, 'dinheiro', 0]] : [])], f => {
    const novo = centavos(f.meu), extra = meu ? centavos(f.extra) : 0;
    if (extra && novo !== meu) return 'Mude só um: o salário ou o extra.';
    // manda a diferença: não apaga o que o outro celular somou
    const op = (soma, quem, mais) => ({ tipo: 'salario', mes: m, soma, ...(com && quem ? { quem } : {}), ...mais });
    const ops = [op(novo - meu + extra, app.nome, f.ja ? { jaSomado: Math.min(novo, semDono) } : {}), ...outros.map(([, valor, quem], i) => op(centavos(f['outro' + i]) - valor, quem))].filter(o => o.soma);
    if (!ops.length) return meu ? 'Digite o valor novo ou toque em Cancelar.' : 'Digite quanto você recebeu.';
    const feitas = lancar(...ops);
    if (!feitas) return FALHOU;
    avisar(`Salário de ${nomeMes(m)}: ${reais(visto().meses[m].salario)}`, () => feitas.forEach(desfazer));
    return '';
  });
}
function abrirGasto(i) {
  const m = mes, e = visto(), g = e.meses[m].gastos[i], daqui = PARCELA.test(g[1]) ? parcelasDaqui(e, g) : [];
  const extra = daqui.length > 1 ? [`Apagar esta e as próximas (${daqui.length})`, () => {
    const ops = lancar(...daqui.map(x => ({ tipo: 'gasto', mes: Number(x[0].slice(5, 7)) - 1, antes: x })));
    desenhar();
    if (ops) avisar(`${ops.length} parcelas apagadas`, () => ops.forEach(desfazer));
  }] : daqui.length ? null : ['Repetir hoje', () => gastar([hoje(), g[1], g[2], g[3], app.nome])];
  const quem = g[4] || '', pessoas = [...new Set([app.nome, quem, ...tudo().meses.flatMap(x => x.gastos.map(y => y[4] || ''))])].map(p => [p, p || 'Sem nome']);
  const cats = [...new Set([...app.estado.categorias, g[2]])].map(c => [c, c || 'Sem categoria']);
  abrir('Mudar gasto', [['valor', 'Valor', 'dinheiro', g[3]], ['texto', 'O que foi', 'texto', g[1]], ['cat', 'Categoria', cats, g[2]], ['quem', 'Quem gastou', pessoas, quem], ['data', 'Data', 'data', g[0]]],
    f => centavos(f.valor) ? mudar('gasto', m, g, [f.data, f.texto.trim(), f.cat, centavos(f.valor), f.quem]) : 'Digite um valor maior que zero.',
    { tipo: 'gasto', mes: m, antes: g }, extra);
}

// De quem é uma conta, um sonho ou um dinheiro guardado. Sem nome = dos dois; o novo nasce no modo que está aberto.
function campoDono(atual, meu, nosso, comOsOutros) {
  if (!temModos()) return [];
  const nomes = [...new Set([app.nome, ...(comOsOutros ? Object.keys(pessoas()) : []), ...(atual ? [atual] : [])])];
  return [['quem', 'De quem é', [...nomes.map(n => [n, n === app.nome ? meu : `De ${n}`]), ['', nosso]], atual ?? dono()]];
}
function abrirConta(chave) {
  if (codigoAntigo()) return;
  const e = tudo(), c = e.contas.find(x => x[0] === chave), padrao = e.categorias.includes('Contas da casa') ? 'Contas da casa' : e.categorias[0];
  const [, nome, valor, cat, dia, deQuem] = c || ['', '', 0, padrao, 10], cats = [...new Set([...e.categorias, cat])].map(x => [x, x || 'Sem categoria']);
  abrir(c ? 'Mudar conta fixa' : 'Nova conta fixa', [['nome', 'Nome da conta', 'texto', nome], ['valor', 'Quanto costuma ser', 'dinheiro', valor], ['dia', 'Vence todo dia', Array.from({ length: 31 }, (_, i) => [String(i + 1), String(i + 1)]), String(dia)], ['cat', 'Categoria', cats, cat], ...campoDono(deQuem, 'Só minha', 'De nós dois', true)], f => {
    const novoNome = f.nome.trim();
    if (!novoNome) return 'Escreva o nome da conta.';
    if (!centavos(f.valor)) return 'Digite um valor maior que zero.';
    if (e.contas.some(x => x[0] !== chave && nomeIgual(x[1], novoNome))) return `Já existe uma conta com esse nome${temModos() ? `. Escreva, por exemplo: ${novoNome} ${app.nome}` : '.'}`;
    const ops = [{ tipo: 'conta', chave: chave || novoId(), antes: c && c.slice(1), novo: [novoNome, centavos(f.valor), f.cat, Number(f.dia), f.quem || ''] }];
    // mudou o nome de uma conta já paga: o gasto acompanha, senão ela voltaria a aparecer como não paga
    const pago = c && !nomeIgual(nome, novoNome) && e.meses[mesAtual()].gastos.find(g => nomeIgual(g[1], nome));
    if (pago) ops.push({ tipo: 'gasto', mes: mesAtual(), ano: anoAtual(), antes: pago, novo: [pago[0] || hoje(), novoNome, ...pago.slice(2)] });
    return lancar(...ops) ? '' : FALHOU;
  }, c && { tipo: 'conta', chave, antes: c.slice(1) });
}
function pagar(chave) {
  const c = visto().contas.find(x => x[0] === chave);
  if (c) gastar([hoje(), c[1], c[3], c[2], app.nome], true);
}

// sobra = [valor, data]: vem do fechamento e já traz o lugar e os juros da última vez
function abrirInvestimento(m, i, sobra) {
  const x = m === undefined ? undefined : visto().meses[m].investimentos[i];
  const e = visto(), ultimos = [...e.guardado.map(g => [g[0], g[3]]), ...e.meses.flatMap(y => y.investimentos.map(z => [z[1], z[3]]))], [lugar, juro] = ultimos.at(-1) || ['', ''];
  const [data, onde, valor, taxa, deQuem] = x || (sobra ? [sobra[1], lugar, sobra[0], juro] : [hoje(), '', 0, '']);
  abrir(x ? 'Mudar dinheiro guardado' : 'Guardar dinheiro', [['valor', 'Valor', 'dinheiro', valor], ['onde', 'Onde investiu', 'texto', onde], ['taxa', 'Juros ao ano, em %', 'taxa', String(taxa).replace('.', ',')], ['data', 'Data', 'data', data], ...campoDono(deQuem, 'Para os meus sonhos', 'Para os sonhos dos dois')], f => {
    const juros = Number(f.taxa.replace('%', '').replace(',', '.').trim() || 0);
    if (!centavos(f.valor)) return 'Digite um valor maior que zero.';
    if (!f.onde.trim()) return 'Escreva onde investiu.';
    if (!(juros >= 0 && juros <= 100)) return 'Digite os juros de 0 a 100. Exemplo: 12,5';
    const erro = mudar('investimento', m, x, [f.data, f.onde.trim(), centavos(f.valor), Math.round(juros * 1e4) / 1e4, ...(temModos() ? [f.quem] : [])]);
    const proximo = completarSonhos(vista(tudo(), f.quem || ''), mesAtual()).find(s => s.falta && !s.sonho[4]);
    if (!erro && !x) avisar(`${reais(centavos(f.valor))} guardados.${proximo ? ` Faltam ${reais(proximo.falta)} para: ${proximo.sonho[1]}` : ''}`);
    return erro;
  }, x && { tipo: 'investimento', mes: m, antes: x });
}
function mandarSobra(m) { // fica anotado no último dia do mês que fechou, para sair da sobra dele
  abrirInvestimento(undefined, undefined, [resumo(visto(), m).sobra, m < 0 ? `${anoAtual() - 1}-12-31` : somaMes(`${anoAtual()}-01-31`, m)]);
}

// Diminui a foto até caber numa célula da planilha (e tira dela o local onde foi feita).
async function encolher(arquivo) {
  const url = URL.createObjectURL(arquivo), img = new Image();
  try {
    img.src = url;
    await img.decode();
    for (let largura = 640; largura >= 240; largura -= 80) {
      const tela = document.createElement('canvas'), escala = Math.max(largura / img.naturalWidth, largura * .625 / img.naturalHeight);
      tela.width = largura; tela.height = largura * .625;
      const w = img.naturalWidth * escala, h = img.naturalHeight * escala;
      tela.getContext('2d').drawImage(img, (tela.width - w) / 2, (tela.height - h) / 2, w, h);
      for (const q of [.8, .65, .5]) { const foto = tela.toDataURL('image/jpeg', q); if (foto.length < 45000) return foto; }
    }
  } finally { URL.revokeObjectURL(url); }
  throw new Error('foto grande demais');
}
function abrirSonho(chave) {
  const s = chave && visto().sonhos.find(x => x[0] === chave), [, nome, valor, prioridade, comprado, foto, deQuem] = s || ['', '', 0, 0, false, ''];
  let nova = '', lendo = false;
  abrir(s ? 'Mudar sonho' : 'Novo sonho', [['nome', fala('O que vocês querem', 'O que você quer'), 'texto', nome], ['valor', 'Quanto custa', 'dinheiro', valor], ['prioridade', 'Prioridade', PRIORIDADES, String(prioridade)],
    ...(s ? [['comprado', 'Situação', [['', 'Juntando dinheiro'], ['1', fala('Já compramos', 'Já comprei')]], comprado ? '1' : '']] : []), ...campoDono(deQuem, 'Só meu', 'De nós dois')], f => {
    if (lendo) return 'Espere a foto terminar de abrir.';
    if (!f.nome.trim()) return 'Escreva o nome do sonho.';
    if (!centavos(f.valor)) return 'Digite quanto custa.';
    const idFoto = nova ? novoId() : foto;
    if (nova && !guardar({ fotos: { ...app.fotos, [idFoto]: nova } })) return FALHOU;
    const novo = [f.nome.trim(), centavos(f.valor), Number(f.prioridade), !!f.comprado, idFoto, f.quem || ''];
    return lancar({ tipo: 'sonho', chave: chave || novoId(), antes: s && s.slice(1), novo }) ? '' : FALHOU;
  }, s && { tipo: 'sonho', chave, antes: s.slice(1) });

  const form = $('#janela form');
  form.querySelector('h2').insertAdjacentHTML('afterend', `<label class="foto"><img alt="" src="${esc(app.fotos[foto] || '')}"${app.fotos[foto] ? '' : ' hidden'}><span>${app.fotos[foto] ? 'Trocar foto' : 'Colocar foto'}</span><input type="file" accept="image/*"></label>`);
  const entrada = form.querySelector('[type=file]'), img = form.querySelector('.foto img'), erro = form.querySelector('.erro');
  entrada.onchange = async () => {
    if (!entrada.files[0]) return;
    lendo = true; erro.textContent = '';
    try { nova = await encolher(entrada.files[0]); img.src = nova; img.hidden = false; form.querySelector('.foto span').textContent = 'Trocar foto'; } catch { erro.textContent = 'Não consegui abrir essa foto. Escolha outra.'; }
    lendo = false;
  };
}

async function ligar(form) {
  const nome = form.elements.nome.value.trim(), url = form.elements.url.value.trim(), codigo = form.elements.codigo.value.trim();
  const erro = form.querySelector('.erro'), botao = form.querySelector('button');
  if (!nome) { erro.textContent = 'Coloque o seu nome, para saber quem gastou.'; return; }
  if (!/^https:\/\/script\.google\.com\/(a\/)?macros\/\S+\/exec$/.test(url)) { erro.textContent = 'O endereço começa com https://script.google.com e termina com /exec. Copie de novo do Apps Script.'; return; }
  if (!codigo) { erro.textContent = 'Cole o código que está no fim da aba “Como usar”.'; return; }
  erro.textContent = ''; botao.disabled = true; botao.textContent = 'Ligando…';
  let r;
  try { r = await chamar(url, codigo, []); } catch { r = { erro: 'rede' }; }
  botao.disabled = false; botao.textContent = 'Ligar à planilha';
  if (!r.estado) {
    erro.textContent = {
      codigo: 'O código não confere. Copie de novo da aba “Como usar”.',
      falha: 'A planilha respondeu com erro. Rode a função instalar no Apps Script e tente de novo.',
    }[r.erro] || 'A planilha não respondeu. Veja a internet e se o acesso do app da Web está como “Qualquer pessoa”.';
    return;
  }
  if (!guardar({ nome, url, codigo, estado: r.estado, fotos: { ...app.fotos, ...r.fotos } })) return;
  situacao = ''; tela = 'inicio';
  desenhar();
  avisar('Pronto, app ligado à planilha');
  sincronizar();
}

function trocarModo(novo) {
  if (novo === 'pessoal' && !temModos()) return avisar('Falta colar o código novo na planilha e publicar a Nova versão.');
  modo = novo; filtro = ''; rascunho = null; todas = false;
  desenhar();
  $(`[data-modo="${modo}"]`).focus({ preventScroll: true });
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.tecla) {
    const novo = d.tecla === '⌫' ? Math.floor(digitado / 10) : Number(String(digitado) + d.tecla);
    if (novo < 1e10) digitado = novo;
    mostrarValor();
    $('#toast').hidden = true; // não cobrir as categorias no próximo lançamento
  } else if (d.cat) anotar(d.cat);
  else if (d.modo) trocarModo(d.modo);
  else if (d.tela) { tela = d.tela; rascunho = null; filtro = ''; parte = 'resumo'; todas = false; mes = marcado = mesAtual(); desenhar(); $('#tela').scrollTop = 0; }
  else if (d.ir) { mes += Number(d.ir); filtro = ''; desenhar(); }
  else if (d.filtro !== undefined) { tela = 'mes'; filtro = d.filtro; parte = 'gastos'; desenhar(); $('#tela').scrollTop = 0; }
  else if (d.parte) { parte = d.parte; filtro = ''; desenhar(); $('#tela').scrollTop = 0; }
  else if (d.acao === 'todas') { todas = !todas; desenhar(); }
  else if (d.marcar) { marcado = Number(d.marcar); desenhar(); $(`[data-marcar="${marcado}"]`).focus({ preventScroll: true }); }
  else if (d.gasto) abrirGasto(Number(d.gasto));
  else if (d.investimento) abrirInvestimento(...d.investimento.split('-').map(Number));
  else if (d.conta) abrirConta(d.conta);
  else if (d.pagar) pagar(d.pagar);
  else if (d.sobra) mandarSobra(Number(d.sobra));
  else if (d.passo) { const [i, n] = d.passo.split(',').map(Number); rascunho[i] += n; desenhar(); const volta = $(`[data-passo="${d.passo}"]`); (volta.disabled ? $(`[data-passo="${i},${-n}"]`) : volta).focus({ preventScroll: true }); }
  else if (d.acao === 'combinar') combinar(String(rascunho) === String(SUGERIDO) ? null : rascunho);
  else if (d.acao === 'sugestao') combinar(null);
  else if (d.acao === 'conta') abrirConta();
  else if (d.acao === 'salario') abrirSalario();
  else if (d.acao === 'investir') abrirInvestimento();
  else if (d.acao === 'sonho') abrirSonho();
  else if (d.sonho) abrirSonho(d.sonho);
  else if (d.acao === 'ligacao') { if (situacao === 'codigo') { tela = 'ligar'; desenhar(); } else sincronizar(); }
});
document.addEventListener('submit', ev => { if (ev.target.id === 'ligar') { ev.preventDefault(); ligar(ev.target); } });
document.addEventListener('input', ev => { if (ev.target.id === 'desc') descricao = ev.target.value; if (ev.target.id === 'vezes') vezes = Number(ev.target.value); });
document.addEventListener('keydown', ev => { if (ev.target.id === 'desc' && ev.key === 'Enter') ev.target.blur(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { saiu = Date.now(); return; }
  // o iPhone às vezes só esconde o app: depois de 5 minutos fora, conta como abrir de novo
  if (saiu && Date.now() - saiu > 3e5 && !$('#janela').open && modo !== 'pessoal') { modo = 'pessoal'; filtro = ''; rascunho = null; desenhar(); }
  letra(); sincronizar();
});
addEventListener('online', sincronizar);

// O texto acompanha o tamanho de letra escolhido no iPhone, até onde as telas aguentam.
function letra() {
  const raiz = document.documentElement;
  if (!CSS.supports('font', '-apple-system-body')) return;
  raiz.style.font = '-apple-system-body';
  const tamanho = parseFloat(getComputedStyle(raiz).fontSize);
  raiz.style.font = '';
  raiz.style.fontSize = Math.min(23, Math.max(15, tamanho)) + 'px';
}

if (app.estado) { // esquece fotos que não são mais de nenhum sonho
  const usadas = new Set(tudo().sonhos.map(s => s[5]));
  guardar({ fotos: Object.fromEntries(Object.entries(app.fotos).filter(([k]) => usadas.has(k))) });
}
letra();
desenhar();
sincronizar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
