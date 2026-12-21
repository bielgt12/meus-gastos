// Contas do app, iguais às da planilha. Dinheiro em centavos; mês de 0 (Jan) a 11 (Dez).
// gasto = [data, texto, categoria, centavos, quem gastou]; investimento = [data, onde, centavos, juros % ao ano]
const LISTA = { gasto: 'gastos', investimento: 'investimentos' };

// Planilha como ela vai ficar depois que o que está na fila for enviado.
function comFila(estado, fila) {
  const meses = estado.meses.map(m => ({ ...m, gastos: [...m.gastos], investimentos: [...m.investimentos] }));
  const sonhos = [...estado.sonhos];
  for (const op of fila) {
    if (op.tipo === 'sonho') {
      const i = sonhos.findIndex(s => s[0] === op.chave);
      sonhos.splice(i < 0 ? sonhos.length : i, i < 0 ? 0 : 1, ...(op.novo ? [[op.chave, ...op.novo]] : []));
      continue;
    }
    if (op.tipo === 'salario') { meses[op.mes].salario = op.valor ?? meses[op.mes].salario + op.soma; continue; }
    const lista = meses[op.mes][LISTA[op.tipo]];
    if (!op.antes) { lista.push(op.novo); continue; }
    const i = lista.findIndex(x => JSON.stringify(x) === JSON.stringify(op.antes));
    if (i >= 0) lista.splice(i, 1, ...(op.novo ? [op.novo] : []));
  }
  return { ...estado, meses, sonhos };
}

function resumo(estado, mes) {
  const m = estado.meses[mes], porCategoria = {}, porPessoa = {};
  let gastos = 0;
  const investido = m.investimentos.reduce((t, i) => t + i[2], 0);
  const lista = m.gastos.map(g => {
    gastos += g[3];
    const cat = g[2] || 'Sem categoria';
    porCategoria[cat] = (porCategoria[cat] || 0) + g[3];
    const quem = g[4] || 'Sem nome';
    porPessoa[quem] = (porPessoa[quem] || 0) + g[3];
    return { gasto: g, resta: m.salario - investido - gastos };
  });
  return {
    salario: m.salario, gastos, investido, sobra: m.salario - gastos - investido, lista,
    categorias: Object.entries(porCategoria).sort((a, b) => b[1] - a[1]),
    pessoas: Object.entries(porPessoa).sort((a, b) => b[1] - a[1]),
    faltaMeta: Math.max(0, Math.round(m.salario * estado.meta) - investido),
  };
}

// Juros sobre juros: cada investimento começa a render no mês seguinte.
function rendimento(estado) {
  let investido = 0;
  return estado.meses.map((m, k) => {
    investido += m.investimentos.reduce((t, i) => t + i[2], 0);
    let saldo = 0;
    for (let j = 0; j <= k; j++) for (const i of estado.meses[j].investimentos) saldo += i[2] * (1 + i[3] / 100) ** ((k - j) / 12);
    return { investido, juros: saldo - investido, saldo };
  });
}

// O dinheiro investido completa os sonhos em ordem: o que já foi comprado, depois os essenciais, e assim por diante.
// sonho = [chave, nome, centavos, prioridade 0 a 2, já comprado, chave da foto]
function completarSonhos(estado, mes) {
  let livre = Math.round(rendimento(estado)[mes].saldo);
  const ordem = [...estado.sonhos].sort((a, b) => b[4] - a[4] || a[3] - b[3]);
  return ordem.map(sonho => {
    const tem = Math.min(sonho[2], livre);
    livre -= tem;
    return { sonho, tem, falta: sonho[2] - tem };
  });
}
const rendePorMes = i => i[2] * ((1 + i[3] / 100) ** (1 / 12) - 1);
