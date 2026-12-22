// Contas do app, iguais às da planilha. Dinheiro em centavos; mês de 0 (Jan) a 11 (Dez).
// gasto = [data, texto, categoria, centavos, quem gastou]; investimento = [data, onde, centavos, juros % ao ano, de quem]
// conta fixa = [chave, nome, centavos, categoria, dia, de quem]; guardado (anos anteriores) = [onde, quanto colocou, quanto vale, juros % ao ano, de quem]
// "de quem" vazio = dos dois. salario = total do mês; salarios = { nome em minúsculas: quanto } de quem já informou o seu
const LISTA = { gasto: 'gastos', investimento: 'investimentos' };
const PARCELA = /^(.*) \((\d+)\/(\d+)\)$/; // "Geladeira (2/5)"
const nomeIgual = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const chaveDe = nome => nome.trim().toLowerCase();
const soma = (lista, i) => lista.reduce((t, x) => t + x[i], 0);
const copiar = m => ({ ...m, gastos: [...m.gastos], investimentos: [...m.investimentos] });
const anoDe = (op, padrao) => op.ano || Number(((op.novo || op.antes || [''])[0] || '').slice(0, 4)) || padrao;

// Planilha como ela vai ficar depois que o que está na fila for enviado.
function comFila(estado, fila) {
  const meses = estado.meses.map(copiar), dezembro = estado.dezembro && copiar(estado.dezembro);
  const sonhos = [...estado.sonhos], contas = [...estado.contas], depois = [...estado.depois], guardado = estado.guardado.map(g => [...g]);
  let combinado = estado.combinado, combinados = { ...estado.combinados };
  for (const op of fila) {
    if (op.tipo === 'combinado') { if (op.quem === undefined) combinado = op.novo; else if (op.novo) combinados[chaveDe(op.quem)] = op.novo; else delete combinados[chaveDe(op.quem)]; continue; }
    if (op.tipo === 'sonho' || op.tipo === 'conta') {
      const lista = op.tipo === 'sonho' ? sonhos : contas, i = lista.findIndex(s => s[0] === op.chave);
      lista.splice(i < 0 ? lista.length : i, i < 0 ? 0 : 1, ...(op.novo ? [[op.chave, ...op.novo]] : []));
      continue;
    }
    const ano = anoDe(op, estado.ano), passado = ano === estado.ano - 1 && op.mes === 11;
    const m = ano === estado.ano ? meses[op.mes] : passado ? dezembro : null;
    if (op.tipo === 'salario') { // "jaSomado" = a parte que já estava no total, anotada sem nome
      if (!m) continue;
      if (op.quem !== undefined) {
        const k = chaveDe(op.quem), { [k]: tinha = 0, ...resto } = m.salarios || {};
        m.salarios = tinha + op.soma ? { ...resto, [k]: tinha + op.soma } : resto;
      }
      m.salario = Math.max(op.valor ?? m.salario + op.soma - (op.jaSomado || 0), comNome(m));
      continue;
    }
    const lista = m ? m[LISTA[op.tipo]] : ano > estado.ano && op.tipo === 'gasto' ? depois : null;
    if (!lista) continue; // outro ano: vai para a planilha, mas não aparece aqui
    if (op.antes) {
      const i = lista.findIndex(x => JSON.stringify(x) === JSON.stringify(op.antes));
      if (i < 0) continue;
      lista.splice(i, 1, ...(op.novo ? [op.novo] : []));
    } else {
      if (op.unico && lista.some(g => nomeIgual(g[1], op.novo[1]))) continue;
      lista.push(op.novo);
    }
    if (passado && op.tipo === 'investimento') for (const [x, sinal] of [[op.antes, -1], [op.novo, 1]]) if (x) {
      let g = guardado.find(y => y[0] === x[1] && y[3] === x[3] && (y[4] || '') === (x[4] || ''));
      if (!g) guardado.push(g = [x[1], 0, 0, x[3], x[4] || '']);
      g[1] += sinal * x[2]; g[2] += sinal * x[2];
    }
  }
  return { ...estado, combinado, combinados, meses, sonhos, contas, depois, dezembro, guardado: guardado.filter(g => g[2] > 0) };
}

const comNome = m => Object.values(m.salarios || {}).reduce((t, v) => t + v, 0); // parte do salário que já tem dono

// ---------- modos ---------- dono vazio = Casal: tudo somado, com os sonhos dos dois. Com um nome = Pessoal: só o que é dessa pessoa.
function vista(estado, dono) {
  const de = i => x => nomeIgual(x[i] || '', dono), deles = { ...estado, dono, sonhos: estado.sonhos.filter(de(6)), guardado: estado.guardado.filter(de(4)) };
  if (!dono) return deles;
  const meu = m => m && { ...m, salario: (m.salarios || {})[chaveDe(dono)] || 0, gastos: m.gastos.filter(de(4)), investimentos: m.investimentos.filter(de(4)) };
  return { ...deles, combinado: (estado.combinados || {})[chaveDe(dono)] || null, contas: estado.contas.filter(de(5)), meses: estado.meses.map(meu), dezembro: meu(estado.dezembro),
    dosOutros: estado.meses.map(m => m.gastos.filter(g => !de(4)(g))) }; // para saber se a outra pessoa já pagou uma conta sua
}
// O que enche os sonhos deste modo: no Casal, o que cada um guardou para si fica de fora.
const paraSonhos = (estado, m) => m.investimentos.filter(i => nomeIgual(i[4] || '', estado.dono || ''));

// ---------- virada do ano, igual à da planilha: assim o app abre certo em 1º de janeiro mesmo sem internet ----------
function guardadoNoFim(estado) {
  const grupos = {};
  const somar = (onde, posto, saldo, taxa, quem = '') => {
    const g = grupos[JSON.stringify([onde, taxa, quem])] ??= [onde, 0, 0, taxa, quem];
    g[1] += posto; g[2] += saldo;
  };
  for (const [onde, posto, saldo, taxa, quem] of estado.guardado) somar(onde, posto, saldo * (1 + taxa / 100), taxa, quem);
  estado.meses.forEach((m, j) => m.investimentos.forEach(([, onde, valor, taxa, quem]) => somar(onde, valor, valor * (1 + taxa / 100) ** ((11 - j) / 12), taxa, quem)));
  return Object.values(grupos).map(([onde, posto, saldo, taxa, quem]) => [onde, posto, Math.round(saldo), taxa, quem]);
}
function virarAno(estado, ano) {
  while (estado.ano < ano) {
    const novo = estado.ano + 1, meses = estado.meses.map(() => ({ salario: 0, salarios: {}, gastos: [], investimentos: [] })), depois = [];
    for (const g of estado.depois) (Number(g[0].slice(0, 4)) === novo ? meses[Number(g[0].slice(5, 7)) - 1].gastos : depois).push(g);
    estado = { ...estado, ano: novo, guardado: guardadoNoFim(estado), meses, depois, dezembro: estado.meses[11] };
  }
  return estado;
}

// ---------- mês ---------- (mês -1 = dezembro do ano passado)
function resumo(estado, mes) {
  const m = mes < 0 ? estado.dezembro : estado.meses[mes], porCategoria = {}, porPessoa = {};
  let gastos = 0;
  const investido = soma(m.investimentos, 2);
  for (const g of m.gastos) {
    gastos += g[3];
    const cat = g[2] || 'Sem categoria';
    porCategoria[cat] = (porCategoria[cat] || 0) + g[3];
    const quem = g[4] || 'Sem nome';
    porPessoa[quem] = (porPessoa[quem] || 0) + g[3];
  }
  return {
    salario: m.salario, gastos, investido, sobra: m.salario - gastos - investido,
    categorias: Object.entries(porCategoria).sort((a, b) => b[1] - a[1]),
    pessoas: Object.entries(porPessoa).sort((a, b) => b[1] - a[1]),
  };
}

// ---------- divisão do salário ----------
// Cada categoria entra em um grupo: 0 essencial, 1 lazer e vontades. O grupo 2, o futuro, é o dinheiro guardado.
const SUGERIDO = [50, 30, 20]; // % do salário líquido: regra de Warren e Tyagi (2005). Fontes em reports/Divisão ideal do salário do casal.md
const REFERENCIA = { Moradia: 30, 'Dívidas e parcelas': 30 }; // só as áreas em que a pesquisa achou um limite com fonte
const VONTADES = ['Restaurante e delivery', 'Lazer', 'Roupas', 'Assinaturas'];
const combinado = estado => estado.combinado || SUGERIDO;
function divisao(estado, mes) {
  const r = resumo(estado, mes), grupos = [[], []], deQual = c => VONTADES.includes(c) ? 1 : 0;
  const faltam = contasDoMes(estado, mes).itens.filter(x => x.aberta).map(x => x.conta);
  for (const c of r.categorias) grupos[deQual(c[0])].push(c);
  return combinado(estado).map((parte, i) => ({ parte, meta: Math.round(r.salario * parte / 100), valor: i === 2 ? r.investido : soma(grupos[i], 1), categorias: grupos[i] || [], falta: soma(faltam.filter(c => deQual(c[3]) === i), 2) })); // falta = contas fixas a pagar
}

// Gastos separados por dia, do mais novo para o mais antigo: [data, total, [[gasto, posição no mês]]]. Sem data fica no fim.
function porDia(gastos, categoria) {
  const dias = {};
  gastos.forEach((g, i) => { if (!categoria || (g[2] || 'Sem categoria') === categoria) (dias[g[0]] ??= []).unshift([g, i]); });
  return Object.entries(dias).sort((a, b) => a[0] < b[0] ? 1 : -1).map(([data, itens]) => [data, itens.reduce((t, x) => t + x[0][3], 0), itens]);
}

// Uma conta está paga quando o mês tem um gasto com o nome dela, de qualquer um dos dois. As parcelas também são compromisso certo.
function contasDoMes(estado, mes) {
  const gastos = estado.meses[mes].gastos;
  const itens = [...estado.contas].sort((a, b) => a[4] - b[4]).map(conta => {
    const eEla = g => nomeIgual(g[1], conta[1]), paga = gastos.findIndex(eEla);
    return { conta, paga, aberta: paga < 0 && !(estado.dosOutros && estado.dosOutros[mes].some(eEla)) };
  });
  const certos = gastos.filter((g, i) => PARCELA.test(g[1]) || itens.some(x => x.paga === i));
  return { itens, pagas: soma(certos, 3), falta: soma(itens.filter(x => x.aberta).map(x => x.conta), 2) };
}

// A categoria que mais mudou em relação ao mês anterior: [nome, diferença], ou nada se não der para comparar.
function maiorMudanca(estado, mes) {
  const antes = mes > 0 ? estado.meses[mes - 1] : mes === 0 ? estado.dezembro : null;
  if (!antes || !antes.gastos.length) return null;
  const a = Object.fromEntries(resumo(estado, mes - 1).categorias), b = Object.fromEntries(resumo(estado, mes).categorias);
  return Object.keys({ ...a, ...b }).map(c => [c, (b[c] || 0) - (a[c] || 0)]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0] || null;
}

// ---------- parcelas ----------
// Os centavos que sobram da divisão vão na primeira.
const parcelar = (total, vezes) => Array.from({ length: vezes }, (_, i) => Math.floor(total / vezes) + (i ? 0 : total % vezes));
// Mesmo dia, n meses depois; dia 31 vira o último dia nos meses mais curtos.
function somaMes(data, n) {
  const [a, m, d] = data.split('-').map(Number), ultimo = new Date(a, m + n, 0);
  return `${ultimo.getFullYear()}-${String(ultimo.getMonth() + 1).padStart(2, '0')}-${String(Math.min(d, ultimo.getDate())).padStart(2, '0')}`;
}
// Esta parcela e as próximas da mesma compra: mesmo nome, categoria e pessoa, cada uma no mês que lhe cabe.
function parcelasDaqui(estado, gasto) {
  const [, nome, n, total] = gasto[1].match(PARCELA), todas = [...estado.meses.flatMap(m => m.gastos), ...estado.depois], achadas = [gasto];
  for (let k = Number(n) + 1; k <= Number(total); k++) {
    const mes = somaMes(gasto[0].slice(0, 8) + '01', k - n).slice(0, 7);
    const g = todas.find(x => x[1] === `${nome} (${k}/${total})` && x[2] === gasto[2] && x[4] === gasto[4] && x[0].slice(0, 7) === mes && Math.abs(x[3] - gasto[3]) < Number(total));
    if (g) achadas.push(g);
  }
  return achadas;
}

// ---------- nosso futuro ----------
// Juros sobre juros: cada investimento começa a render no mês seguinte. O que veio dos anos anteriores já rende em janeiro.
function rendimento(estado) {
  let investido = soma(estado.guardado, 1);
  return estado.meses.map((m, k) => {
    investido += soma(paraSonhos(estado, m), 2);
    let saldo = 0;
    for (const g of estado.guardado) saldo += g[2] * (1 + g[3] / 100) ** ((k + 1) / 12);
    for (let j = 0; j <= k; j++) for (const i of paraSonhos(estado, estado.meses[j])) saldo += i[2] * (1 + i[3] / 100) ** ((k - j) / 12);
    return { investido, juros: saldo - investido, saldo };
  });
}

// O dinheiro investido completa os sonhos em ordem: o que já foi comprado, depois os essenciais, e assim por diante.
// sonho = [chave, nome, centavos, prioridade 0 a 2, já comprado, chave da foto, de quem]. "ate" = quanto falta juntar até completar este, com os da frente.
function completarSonhos(estado, mes) {
  let livre = Math.round(rendimento(estado)[mes].saldo), ate = 0;
  const ordem = [...estado.sonhos].sort((a, b) => b[4] - a[4] || a[3] - b[3]);
  return ordem.map(sonho => {
    const tem = Math.min(sonho[2], livre), falta = sonho[2] - tem;
    livre -= tem;
    if (!sonho[4]) ate += falta;
    return { sonho, tem, falta, ate };
  });
}
const rendePorMes = i => i[2] * ((1 + i[3] / 100) ** (1 / 12) - 1);

// Quanto vocês guardam por mês: média dos últimos 3 meses fechados, desde o primeiro em que guardaram. Sem nenhum, vale o mês atual.
function ritmo(estado, mes) {
  const guardou = m => soma(paraSonhos(estado, m), 2);
  const fechados = [estado.dezembro, ...estado.meses.slice(0, mes)].filter(Boolean).map(guardou), inicio = fechados.findIndex(v => v > 0);
  const base = inicio < 0 ? [guardou(estado.meses[mes])] : fechados.slice(inicio).slice(-3);
  return Math.round(base.reduce((t, v) => t + v, 0) / base.length);
}
