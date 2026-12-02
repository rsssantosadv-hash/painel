// Contagem de prazo a partir do DJEN (mesma regra da skill "publicacoes"):
// publicação = 1º dia útil após a disponibilização (Lei 11.419/2006, art. 4º, § 3º);
// a contagem começa no 1º dia útil após a publicação (§ 4º; CPC, art. 224).
// É sugestão: quem lança confere e grava o vencimento.

const iso = d => d.toISOString().slice(0, 10);
const dia = s => new Date(s + 'T12:00:00Z');
const soma = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };

export function calendario(feriados, comarca, materia = 'civel') {
  const fechados = new Map();
  const alertas = [], incertos = [];
  const add = (lista = []) => lista.forEach(f => (f.confirmar ? incertos.push(f) : fechados.set(f.data, f.nome)));
  add(feriados.nacionais);
  add(feriados.estaduais?.BA);
  add(feriados.forenses?.TJBA);
  if (comarca && feriados.municipais?.[comarca]) add(feriados.municipais[comarca]);
  else alertas.push('Feriados municipais da comarca não verificados.');
  const suspensoes = (feriados.suspensoes || []).filter(s => s.materias.includes(materia));
  return { fechados, suspensoes, alertas, incertos };
}

export function calcular({ disponibilizacao, dias, contagem = 'úteis', cal, suspensao = true }) {
  if (!disponibilizacao || !dias) return null;
  const alertas = [...cal.alertas];
  const util = d => { const w = d.getUTCDay(); return w !== 0 && w !== 6 && !cal.fechados.has(iso(d)); };
  const suspenso = d => suspensao && cal.suspensoes.some(s => iso(d) >= s.de && iso(d) <= s.ate);
  const proxUtil = d => { let x = soma(d, 1); while (!util(x)) x = soma(x, 1); return x; };

  const publicacao = proxUtil(dia(disponibilizacao));
  let inicio = proxUtil(publicacao);
  let venc;
  if (contagem === 'úteis') {
    let x = inicio, n = 0;
    for (;;) { if (util(x) && !suspenso(x)) { n++; if (n === Number(dias)) break; } x = soma(x, 1); }
    venc = x;
  } else {
    let x = inicio, n = 0;
    for (;;) { if (!suspenso(x)) { n++; if (n === Number(dias)) break; } x = soma(x, 1); }
    while (!util(x)) x = soma(x, 1);   // vencimento em dia sem expediente prorroga
    venc = x;
  }
  const v = iso(venc);
  cal.incertos.filter(f => f.data >= iso(inicio) && f.data <= v)
    .forEach(f => alertas.push(`${f.data.split('-').reverse().join('/')} (${f.nome}): data a confirmar, contada como dia útil.`));
  if (v.slice(5) >= '12-20' || v.slice(5) <= '01-06') alertas.push('Vencimento perto do recesso forense: conferir o expediente.');
  return { publicacao: iso(publicacao), inicio: iso(inicio), vencimento: v, alertas };
}
