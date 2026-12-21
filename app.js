const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const ICONES = { Moradia: '🏠', 'Contas da casa': '💡', Mercado: '🛒', 'Restaurante e delivery': '🍕', Transporte: '🚗', 'Saúde': '💊', 'Educação': '📚', Lazer: '🎉', Roupas: '👕', Assinaturas: '📺', 'Dívidas e parcelas': '💳', Outros: '📦' };
const CHAVE = 'meus-gastos', FALHOU = 'Não foi salvo. Tente de novo.';
const PRIORIDADES = [['0', 'Essencial'], ['1', 'Importante'], ['2', 'Quando der']];
const $ = s => document.querySelector(s);
const icone = c => ICONES[c] || '🏷️';
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const reais = c => (Math.round(c) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const inteiro = c => Math.round(c / 100).toLocaleString('pt-BR');
const pct = (v, t) => (v / t * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const centavos = t => Number(t.replace(/\D/g, '').slice(0, 10));
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const mesAtual = () => new Date().getMonth();
const dia = d => d ? `${d.slice(8)}/${d.slice(5, 7)}` : 'sem data';

// ---------- guardado no iPhone: a ligação, a última planilha vista e a fila do que falta enviar ----------
let app = { nome: '', url: '', codigo: '', estado: null, fila: [], fotos: {} };
try { app = { ...app, ...JSON.parse(localStorage.getItem(CHAVE) || '{}') }; } catch { /* sem dados legíveis: pede a ligação de novo */ }
let tela = 'gastar', mes = mesAtual(), marcado = mesAtual(), digitado = 0, descricao = '', larguras = [0, 0];
let enviando = null, situacao = ''; // situacao: '' | 'rede' | 'codigo' | 'falha'

function guardar(novo) {
  try { localStorage.setItem(CHAVE, JSON.stringify({ ...app, ...novo })); } catch { avisar('Não foi salvo: o iPhone está sem espaço para o app.'); return false; }
  app = { ...app, ...novo };
  return true;
}
const visto = () => comFila(app.estado, app.fila);
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function lancar(...ops) {
  const prontas = ops.map(op => ({ id: novoId(), ...op }));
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
  const enviados = enviando = new Set(app.fila.map(o => o.id));
  topo();
  let r;
  try { r = await chamar(app.url, app.codigo, app.fila); } catch { r = { erro: 'rede' }; }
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
  const noMes = tela === 'mes', m = noMes ? mes : mesAtual();
  const nome = noMes
    ? `<div class="troca"><button data-ir="-1" aria-label="Mês anterior"${m ? '' : ' disabled'}>‹</button>${MESES[m]}<button data-ir="1" aria-label="Próximo mês"${m < 11 ? '' : ' disabled'}>›</button></div>`
    : `<b>${{ gastar: MESES[m], ano: 'Resumo do ano', investir: 'Nosso futuro', ligar: 'Ligação' }[tela]}</b>`;
  let corpo = '';
  if (tela === 'gastar' || noMes) {
    const r = resumo(visto(), m);
    if (!r.salario) {
      corpo = `<div class="pergunta">Quanto vocês ganham em ${MESES[m].toLowerCase()}?</div><button class="acao clara" data-acao="salario">Colocar meu salário</button>`;
    } else {
      if (r.sobra < 0) h.className = 'negativo';
      const base = Math.max(r.salario, r.gastos + r.investido);
      const d = new Date(), ponto = d.getDate() / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() * 100;
      const hojeNaRegua = m === mesAtual() ? `<i class="hoje" style="left:${ponto}%"></i><span style="left:${Math.min(94, Math.max(6, ponto))}%">hoje</span>` : '';
      corpo = `<div>${r.sobra < 0 ? 'Passou do salário em' : m === mesAtual() ? 'Ainda resta' : 'Sobrou'}</div><div class="resta">${reais(Math.abs(r.sobra))}</div>
        <div class="regua" role="img" aria-label="Gastos: ${pct(r.gastos, r.salario)} do salário. Investido: ${pct(r.investido, r.salario)}.">
        <i class="g" style="width:${larguras[0]}%"></i><i class="v" style="left:${larguras[0]}%;width:${larguras[1]}%"></i>${hojeNaRegua}</div>`;
      larguras = [r.gastos / base * 100, r.investido / base * 100];
    }
  }
  h.innerHTML = `<div class="cabeca">${nome}${ligacao()}</div>${corpo}`;
  const g = h.querySelector('.g'), v = h.querySelector('.v');
  if (g) {
    g.getBoundingClientRect(); // desenha a largura antiga antes, para a régua crescer até a nova
    g.style.width = v.style.left = larguras[0] + '%';
    v.style.width = larguras[1] + '%';
  }
}

const barra = (nome, valor, maior, nota) => `<div class="barra"><div><span>${nome}</span><strong>${reais(valor)}</strong></div><i style="width:${valor / maior * 100}%"></i><small class="nota">${nota}</small></div>`;

// series = [[nome, cor, valor de cada mês]], empilhadas. Os números do mês tocado aparecem na legenda.
function colunas(series, frase) {
  const maior = Math.max(...MESES.map((_, i) => series.reduce((t, s) => t + s[2][i], 0)));
  if (!maior) return '';
  const casa = 10 ** Math.floor(Math.log10(maior)), teto = [1, 2, 4, 5, 10].map(n => n * casa).find(n => n >= maior);
  const legenda = series.map(([n, cor, v]) => `<span><i class="chave" style="background:var(${cor})"></i>${n} ${reais(v[marcado])}</span>`).join('');
  const grade = [1, .5, 0].map(p => `<hr style="bottom:${p * 100}%">${p ? `<em style="top:${(1 - p) * 100}%">R$ ${inteiro(teto * p)}</em>` : ''}`).join('');
  const meses = MESES.map((m, i) => `<button data-marcar="${i}" aria-pressed="${i === marcado}" aria-label="${m}: ${series.map(s => `${s[0]} ${reais(s[2][i])}`).join(', ')}">${
    series.filter(s => s[2][i] > 0).map(s => `<i style="height:${s[2][i] / teto * 100}%;background:var(${s[1]})"></i>`).join('')}<span>${m.slice(0, 3)}</span></button>`).join('');
  return `<div class="leitura" aria-live="polite"><b>${MESES[marcado]}: ${frase(marcado)}</b>${legenda}</div><div class="grafico">${grade}${meses}</div>`;
}

// A foto começa em preto e branco e ganha cor conforme o dinheiro chega.
function cartaoSonho({ sonho: [chave, nome, valor, prioridade, comprado, foto], tem, falta }) {
  const parte = comprado ? 100 : Math.floor(tem / valor * 100), src = app.fotos[foto];
  const imagem = classe => src ? `<img class="${classe}" src="${esc(src)}" alt="">` : `<i class="${classe} semfoto">✨</i>`;
  const frase = comprado ? 'Comprado' : falta ? `Já temos ${reais(tem)}. Faltam ${reais(falta)}.` : 'Dinheiro completo. Já dá para comprar!';
  return `<button class="sonho" data-sonho="${esc(chave)}"><span class="quadro">${imagem('cinza')}<span class="cor" style="clip-path:inset(0 ${100 - parte}% 0 0)">${imagem('')}</span>${parte > 0 && parte < 100 ? `<i class="ponta" style="left:${parte}%"></i>` : ''}<b>${parte}%</b></span>
    <span class="nome"><strong>${esc(nome)}</strong><strong>${reais(valor)}</strong></span><small>${PRIORIDADES[prioridade][1]}. ${frase}</small></button>`;
}

const TELAS = {
  ligar: () => {
    const instalado = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    return `${instalado ? '' : '<div class="recado"><b>Primeiro, coloque o app na tela do iPhone.</b><br>No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”. Abra pelo ícone e continue por lá.</div>'}
      ${app.estado && !app.nome ? '<div class="recado"><b>Agora o app separa os gastos por pessoa.</b><br>Coloque o seu nome e toque em Ligar.</div>' : ''}
      <h2>Ligar à planilha de vocês</h2><p class="nota">Só precisa fazer isto uma vez em cada celular. Os dois usam o mesmo endereço e o mesmo código.</p>
      <form id="ligar"><label>Seu nome<input class="campo" name="nome" maxlength="30" autocomplete="given-name" placeholder="Para saber quem gastou" value="${esc(app.nome)}"></label>
      <label>Endereço do app da Web<input class="campo" name="url" type="url" autocomplete="off" autocapitalize="off" placeholder="https://script.google.com/…/exec" value="${esc(app.url)}"></label>
      <label>Código do app<input class="campo" name="codigo" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(app.codigo)}"></label>
      <p class="erro" role="alert"></p><button class="acao">Ligar à planilha</button></form>
      ${app.estado && app.nome ? '<button class="acao leve" data-tela="gastar">Voltar</button>' : ''}`;
  },

  gastar: () => `<div id="gastar"><div class="valor" id="valor" aria-live="polite"></div>
    <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '00', 0, '⌫'].map(k => `<button data-tecla="${k}"${k === '⌫' ? ' aria-label="Apagar"' : ''}>${k}</button>`).join('')}</div>
    <input class="campo" id="desc" maxlength="60" autocomplete="off" enterkeyhint="done" aria-label="O que foi? (opcional)" placeholder="O que foi? (opcional)" value="${esc(descricao)}">
    <div class="nota" style="margin:0">Toque na categoria para salvar</div>
    <div class="cats">${app.estado.categorias.map(c => `<button data-cat="${esc(c)}"><b aria-hidden="true">${icone(c)}</b>${esc(c)}</button>`).join('')}</div></div>`,

  mes: () => {
    const e = visto(), r = resumo(e, mes), s = r.salario, meta = Math.round(s * e.meta);
    const recado = r.sobra < 0 ? ['ruim', 'Os gastos e investimentos passaram do salário.'] : r.gastos > s * .8 ? ['ruim', 'Cuidado: os gastos já passaram de 80% do salário.'] : ['', 'Tudo certo: as contas cabem no salário.'];
    return `${s ? `<div class="recado ${recado[0]}">${recado[1]}</div>` : ''}
      ${s && mes === mesAtual() ? '<p class="nota">Na régua lá em cima, branco é o que você gastou e verde é o que investiu. Se o branco passou da linha amarela de hoje, você está gastando rápido demais.</p>' : ''}
      <h2>A conta do mês</h2>
      <button class="linha conta" data-acao="salario"><span><b class="sinal"></b>Salário<small>De vocês dois, somado. Toque para somar ou corrigir</small></span><strong>${reais(s)}</strong></button>
      <div class="linha conta"><span><b class="sinal">−</b>Gastos<small>${s ? pct(r.gastos, s) + ' do salário' : 'O que você pagou'}</small></span><strong>${reais(r.gastos)}</strong></div>
      <div class="linha conta"><span><b class="sinal">−</b>Investido<small>${s ? pct(r.investido, s) + ' do salário' : 'O que você guardou'}</small></span><strong>${reais(r.investido)}</strong></div>
      <div class="linha conta fim"><span><b class="sinal">=</b>${r.sobra < 0 ? 'Faltou' : 'Sobrou'}</span><strong${r.sobra < 0 ? ' class="vermelho"' : ''}>${reais(Math.abs(r.sobra))}</strong></div>
      ${meta ? `<h2>Meta: investir ${pct(e.meta, 1)} do salário</h2><div class="medidor"><i style="width:${Math.min(100, r.investido / meta * 100)}%"></i></div>
        <p class="nota">${r.faltaMeta ? `Faltam ${reais(r.faltaMeta)} para chegar a ${reais(meta)}.` : `Meta batida: você investiu ${reais(r.investido)}, e a meta era ${reais(meta)}.`}</p>` : ''}
      ${r.categorias.length ? '<h2>Para onde foi o dinheiro</h2>' + r.categorias.map(([c, v]) => barra(`${icone(c)} ${esc(c)}`, v, r.categorias[0][1], `${pct(v, s || r.gastos)} ${s ? 'do salário' : 'dos gastos'}`)).join('') : ''}
      ${r.pessoas.length ? '<h2>Quem gastou</h2>' + r.pessoas.map(([p, v]) => barra(esc(p), v, r.pessoas[0][1], `${pct(v, r.gastos)} dos gastos`)).join('') : ''}
      <h2>Lista de gastos</h2><p class="nota">${r.lista.length ? 'Toque em um gasto para mudar ou apagar.' : `Nenhum gasto em ${MESES[mes].toLowerCase()}. Anote o primeiro na tela Gastar.`}</p>
      ${r.lista.map(({ gasto: g, resta }, i) => `<button class="linha" data-gasto="${i}"><span>${icone(g[2])} ${esc(g[1] || g[2] || 'Sem nome')}<small>${dia(g[0])}, ${esc(g[2] || 'sem categoria')}${g[4] ? `, ${esc(g[4])}` : ''}</small></span><strong>${reais(g[3])}${s ? `<small>resta ${reais(resta)}</small>` : ''}</strong></button>`).reverse().join('')}`;
  },

  ano: () => {
    const e = visto(), rs = MESES.map((_, i) => resumo(e, i)), campos = ['salario', 'gastos', 'investido', 'sobra'];
    const celulas = r => campos.map(k => `<td${r[k] < 0 ? ' class="vermelho"' : ''}>${r[k] ? inteiro(r[k]) : '–'}</td>`).join('');
    const total = Object.fromEntries(campos.map(k => [k, rs.reduce((t, r) => t + r[k], 0)]));
    const grafico = colunas([['Gastos', '--gasto', rs.map(r => r.gastos)], ['Investido', '--investe', rs.map(r => r.investido)]],
      i => rs[i].salario ? `${rs[i].sobra < 0 ? 'faltou' : 'sobrou'} ${reais(Math.abs(rs[i].sobra))}` : 'sem salário anotado');
    return `<h2>Para onde vai o salário</h2><p class="nota">${grafico ? 'Toque em um mês para ver os números.' : 'O gráfico aparece quando você anotar o primeiro gasto.'}</p>${grafico}
      <h2>Mês a mês</h2><p class="nota">Em reais, sem os centavos.</p>
      <table><thead><tr><th scope="col">Mês</th><th scope="col">Salário</th><th scope="col">Gastos</th><th scope="col">Investido</th><th scope="col">Sobrou</th></tr></thead>
      <tbody>${rs.map((r, i) => `<tr><th scope="row">${MESES[i].slice(0, 3)}</th>${celulas(r)}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th>${celulas(total)}</tr></tfoot></table>
      <button class="acao leve" data-tela="ligar" style="margin-top:28px">Ligação com a planilha</button>`;
  },

  investir: () => {
    const e = visto(), r = rendimento(e), agora = r[mesAtual()], fim = r[11];
    const itens = e.meses.flatMap((m, k) => m.investimentos.map((x, i) => [x, k, i])).reverse();
    const sonhos = completarSonhos(e, mesAtual()), cartoes = lista => lista.map(cartaoSonho).join('');
    const juntando = sonhos.filter(x => !x.sonho[4]), comprados = sonhos.filter(x => x.sonho[4]);
    return `<div class="dupla"><button class="acao" data-acao="investir">Guardar dinheiro</button><button class="acao leve" data-acao="sonho">Novo sonho</button></div>
      <h2>Nossos sonhos</h2><p class="nota">${juntando.length ? 'Cada valor guardado vai colorindo as fotos, começando pelos essenciais.' : 'Cadastre algo que vocês querem: uma viagem, a geladeira nova, a entrada da casa.'}</p>
      ${cartoes(juntando)}${comprados.length ? `<h2>Já conquistamos</h2>${cartoes(comprados)}` : ''}
      <h2>Quanto já rendeu</h2>
      <div class="linha conta"><span><b class="sinal"></b>Você colocou</span><strong>${reais(agora.investido)}</strong></div>
      <div class="linha conta"><span><b class="sinal">+</b>Juros até agora</span><strong>${reais(agora.juros)}</strong></div>
      <div class="linha conta fim"><span><b class="sinal">=</b>Vale hoje</span><strong>${reais(agora.saldo)}</strong></div>
      ${fim.saldo ? `<h2>Até o fim do ano</h2><p class="nota">Sem resgatar nada, você chega a dezembro com ${reais(fim.saldo)}. Toque em um mês para ver os números.</p>`
        + colunas([['Você colocou', '--investe', r.map(x => x.investido)], ['Juros', '--juros', r.map(x => x.juros)]], i => reais(r[i].saldo)) : ''}
      <h2>Dinheiro guardado</h2>
      ${itens.map(([x, k, i]) => `<button class="linha" data-investimento="${k}-${i}"><span>${esc(x[1] || 'Sem nome')}<small>${dia(x[0])}, ${x[3].toLocaleString('pt-BR')}% ao ano</small></span><strong>${reais(x[2])}<small>rende ${reais(rendePorMes(x))} por mês</small></strong></button>`).join('') || '<p class="nota">Nada guardado neste ano ainda.</p>'}
      <p class="nota" style="margin-top:14px">É uma estimativa com juros sobre juros. Não desconta imposto nem taxas, e cada valor começa a render no mês seguinte.</p>`;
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
  document.querySelectorAll('#abas button').forEach(b => b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
}

// ---------- ações ----------
function desfazer(op) {
  const aindaAqui = app.fila.some(o => o.id === op.id) && !(enviando && enviando.has(op.id));
  if (aindaAqui) guardar({ fila: app.fila.filter(o => o.id !== op.id) });
  else if (op.tipo === 'salario') lancar({ tipo: 'salario', mes: op.mes, soma: -op.soma });
  else lancar({ tipo: op.tipo, mes: op.mes, chave: op.chave, antes: op.novo, novo: op.antes });
  desenhar();
}
function anotar(cat) {
  if (!digitado) return avisar('Digite o valor primeiro.');
  const ops = lancar({ tipo: 'gasto', mes: mesAtual(), novo: [hoje(), descricao.trim(), cat, digitado, app.nome] });
  if (!ops) return;
  digitado = 0; descricao = '';
  desenhar();
  avisar(`${reais(ops[0].novo[3])} em ${cat}`, () => desfazer(ops[0]));
}
// Se a data foi para outro mês, o lançamento troca de aba na planilha.
function mudar(tipo, m, antes, novo) {
  const destino = Number(novo[0].slice(5, 7)) - 1;
  const ops = !antes || destino === m ? [{ tipo, mes: destino, antes, novo }] : [{ tipo, mes: destino, novo }, { tipo, mes: m, antes }];
  return lancar(...ops) ? '' : FALHOU;
}

// Janela única de edição: campos = [nome, rótulo, tipo, valor]
function abrir(titulo, campos, aoSalvar, apagar) {
  const j = $('#janela');
  const extra = { data: 'type="date" required', dinheiro: 'inputmode="numeric" autocomplete="off" data-dinheiro', taxa: 'inputmode="decimal" autocomplete="off" placeholder="Exemplo: 12,5"', texto: 'maxlength="60" autocomplete="off"' };
  const campo = ([nome, , tipo, v]) => Array.isArray(tipo) // lista de [valor, texto]
    ? `<select class="campo" name="${nome}">${tipo.map(([c, texto]) => `<option value="${esc(c)}"${c === v ? ' selected' : ''}>${esc(texto)}</option>`).join('')}</select>`
    : `<input class="campo" name="${nome}" ${extra[tipo]} value="${esc(tipo === 'dinheiro' ? reais(v) : v)}">`;
  j.innerHTML = `<form><h2>${titulo}</h2>${campos.map(c => `<label>${c[1]}${campo(c)}</label>`).join('')}
    <p class="erro" role="alert"></p><button class="acao">Salvar</button><button type="button" class="acao leve" data-fechar>Cancelar</button>${apagar ? '<button type="button" class="acao apaga" data-apagar>Apagar</button>' : ''}</form>`;
  j.querySelectorAll('[data-dinheiro]').forEach(i => { i.oninput = () => { i.value = reais(centavos(i.value)); }; });
  j.querySelector('form').onsubmit = ev => {
    ev.preventDefault();
    const erro = aoSalvar(Object.fromEntries(new FormData(ev.target)));
    if (erro) j.querySelector('.erro').textContent = erro; else { j.close(); desenhar(); }
  };
  j.querySelector('[data-fechar]').onclick = () => { j.close(); desenhar(); };
  if (apagar) j.querySelector('[data-apagar]').onclick = () => {
    j.close();
    const ops = lancar(apagar);
    desenhar();
    if (ops) avisar('Apagado', () => desfazer(ops[0]));
  };
  j.showModal();
}
function abrirSalario() {
  const m = tela === 'mes' ? mes : mesAtual(), atual = visto().meses[m].salario, nome = `Salário de ${MESES[m].toLowerCase()}`;
  abrir(nome, [['soma', atual ? `Quanto você recebeu (vai somar aos ${reais(atual)})` : 'Quanto você recebeu', 'dinheiro', 0],
    ...(atual ? [['total', 'Ou corrija o total de vocês dois', 'dinheiro', atual]] : [])], f => {
    const recebeu = centavos(f.soma), correcao = atual ? centavos(f.total) - atual : 0;
    if (recebeu && correcao) return 'Preencha só um: o que você recebeu ou o total corrigido.';
    if (!recebeu && !correcao) return 'Digite quanto você recebeu.';
    const ops = lancar({ tipo: 'salario', mes: m, soma: recebeu || correcao }); // manda a diferença: não apaga o que o outro somou
    if (!ops) return FALHOU;
    avisar(`${nome}: ${reais(visto().meses[m].salario)}`, () => desfazer(ops[0]));
    return '';
  });
}
function abrirGasto(i) {
  const m = mes, g = visto().meses[m].gastos[i];
  const quem = g[4] || '', pessoas = [...new Set([app.nome, quem, ...visto().meses.flatMap(x => x.gastos.map(y => y[4] || ''))])].map(p => [p, p || 'Sem nome']);
  const cats = [...new Set([...app.estado.categorias, g[2]])].map(c => [c, c || 'Sem categoria']);
  abrir('Mudar gasto', [['valor', 'Valor', 'dinheiro', g[3]], ['texto', 'O que foi', 'texto', g[1]], ['cat', 'Categoria', cats, g[2]], ['quem', 'Quem gastou', pessoas, quem], ['data', 'Data', 'data', g[0]]],
    f => centavos(f.valor) ? mudar('gasto', m, g, [f.data, f.texto.trim(), f.cat, centavos(f.valor), f.quem]) : 'Digite um valor maior que zero.',
    { tipo: 'gasto', mes: m, antes: g });
}
function abrirInvestimento(m, i) {
  const x = m === undefined ? undefined : visto().meses[m].investimentos[i];
  const [data, onde, valor, taxa] = x || [hoje(), '', 0, ''];
  abrir(x ? 'Mudar dinheiro guardado' : 'Guardar dinheiro', [['valor', 'Valor', 'dinheiro', valor], ['onde', 'Onde investiu', 'texto', onde], ['taxa', 'Juros ao ano, em %', 'taxa', String(taxa).replace('.', ',')], ['data', 'Data', 'data', data]], f => {
    const juros = Number(f.taxa.replace('%', '').replace(',', '.').trim() || 0);
    if (!centavos(f.valor)) return 'Digite um valor maior que zero.';
    if (!f.onde.trim()) return 'Escreva onde investiu.';
    if (!(juros >= 0 && juros <= 100)) return 'Digite os juros de 0 a 100. Exemplo: 12,5';
    const erro = mudar('investimento', m, x, [f.data, f.onde.trim(), centavos(f.valor), Math.round(juros * 1e4) / 1e4]);
    const proximo = completarSonhos(visto(), mesAtual()).find(s => s.falta && !s.sonho[4]);
    if (!erro && !x) avisar(`${reais(centavos(f.valor))} guardados.${proximo ? ` Faltam ${reais(proximo.falta)} para: ${proximo.sonho[1]}` : ''}`);
    return erro;
  }, x && { tipo: 'investimento', mes: m, antes: x });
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
  const s = chave && visto().sonhos.find(x => x[0] === chave), [, nome, valor, prioridade, comprado, foto] = s || ['', '', 0, 0, false, ''];
  let nova = '', lendo = false;
  abrir(s ? 'Mudar sonho' : 'Novo sonho', [['nome', 'O que vocês querem', 'texto', nome], ['valor', 'Quanto custa', 'dinheiro', valor], ['prioridade', 'Prioridade', PRIORIDADES, String(prioridade)],
    ...(s ? [['comprado', 'Situação', [['', 'Juntando dinheiro'], ['1', 'Já compramos']], comprado ? '1' : '']] : [])], f => {
    if (lendo) return 'Espere a foto terminar de abrir.';
    if (!f.nome.trim()) return 'Escreva o nome do sonho.';
    if (!centavos(f.valor)) return 'Digite quanto custa.';
    const idFoto = nova ? novoId() : foto;
    if (nova && !guardar({ fotos: { ...app.fotos, [idFoto]: nova } })) return FALHOU;
    const novo = [f.nome.trim(), centavos(f.valor), Number(f.prioridade), !!f.comprado, idFoto];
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
  situacao = ''; tela = 'gastar';
  desenhar();
  avisar('Pronto, app ligado à planilha');
  sincronizar();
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
  else if (d.tela) { tela = d.tela; mes = marcado = mesAtual(); desenhar(); $('#tela').scrollTop = 0; }
  else if (d.ir) { mes += Number(d.ir); desenhar(); }
  else if (d.marcar) { marcado = Number(d.marcar); desenhar(); $(`[data-marcar="${marcado}"]`).focus({ preventScroll: true }); }
  else if (d.gasto) abrirGasto(Number(d.gasto));
  else if (d.investimento) abrirInvestimento(...d.investimento.split('-').map(Number));
  else if (d.acao === 'salario') abrirSalario();
  else if (d.acao === 'investir') abrirInvestimento();
  else if (d.acao === 'sonho') abrirSonho();
  else if (d.sonho) abrirSonho(d.sonho);
  else if (d.acao === 'ligacao') { if (situacao === 'codigo') { tela = 'ligar'; desenhar(); } else sincronizar(); }
});
document.addEventListener('submit', ev => { if (ev.target.id === 'ligar') { ev.preventDefault(); ligar(ev.target); } });
document.addEventListener('input', ev => { if (ev.target.id === 'desc') descricao = ev.target.value; });
document.addEventListener('keydown', ev => { if (ev.target.id === 'desc' && ev.key === 'Enter') ev.target.blur(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
addEventListener('online', sincronizar);

if (app.estado) { // esquece fotos que não são mais de nenhum sonho
  const usadas = new Set(visto().sonhos.map(s => s[5]));
  guardar({ fotos: Object.fromEntries(Object.entries(app.fotos).filter(([k]) => usadas.has(k))) });
}
desenhar();
sincronizar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
