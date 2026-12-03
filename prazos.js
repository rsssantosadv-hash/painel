// Contagem de prazo a partir do marco inicial (sugestão: quem lança confere e grava o vencimento).
// Regras por marco:
//   disponibilizacao  DJEN/DJe: publicação = 1º dia útil após a disponibilização (Lei 11.419/2006, art. 4º, § 3º);
//                     a contagem começa no 1º dia útil após a publicação (art. 4º, § 4º; CPC, art. 224, §§ 2º e 3º).
//   publicacao        data da publicação já conhecida: contagem no 1º dia útil seguinte (CPC, art. 224, § 3º).
//   leitura           intimação eletrônica aberta no sistema (PJe, PROJUDI, eproc): intimado na data da consulta;
//                     consulta em dia não útil vale no 1º dia útil seguinte (Lei 11.419, art. 5º, §§ 1º e 2º; CPC, art. 231, V).
//   tacita            intimação eletrônica não aberta: intimado no 10º dia corrido após o envio (Lei 11.419, art. 5º, § 3º);
//                     se cair em dia não útil, no 1º dia útil seguinte (cautela; conferir o entendimento do tribunal).
//   juntada           juntada aos autos do AR ou do mandado cumprido (CPC, art. 231, I e II).
//   audiencia         intimação feita em audiência ou em cartório (CPC, art. 1.003, § 1º; Lei 9.099/95, art. 19, § 1º).
//   inicio            quem lança já sabe o 1º dia da contagem.
// Em todos, o dia do começo é excluído e o do vencimento incluído (CPC, art. 224, caput).

const iso = d => d.toISOString().slice(0, 10);
const dia = s => new Date(s + 'T12:00:00Z');
const soma = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
const brd = s => s.split('-').reverse().join('/');
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const bre = d => `${brd(iso(d))} (${SEM[d.getUTCDay()]})`;

// Ramo do direito: forma de contagem e suspensão de fim de ano próprias de cada um.
export const RAMOS = {
  civel: { rotulo: 'Cível, consumidor e família (CPC)', contagem: 'úteis', materia: 'civel', base: 'CPC, art. 219: dias úteis' },
  juizado_civel: { rotulo: 'Juizado Especial Cível e da Fazenda (Lei 9.099)', contagem: 'úteis', materia: 'juizado_civel', base: 'Lei 9.099/95, art. 12-A: dias úteis' },
  trabalhista: { rotulo: 'Trabalhista (CLT)', contagem: 'úteis', materia: 'trabalhista', base: 'CLT, art. 775: dias úteis' },
  penal: { rotulo: 'Penal e violência doméstica (CPP)', contagem: 'corridos', materia: 'penal', base: 'CPP, art. 798: dias corridos, contínuos; vencimento em dia sem expediente prorroga (§ 3º); intimação na sexta, contagem na segunda (Súmula 310/STF)' },
  jecrim: { rotulo: 'Juizado Especial Criminal (Lei 9.099 e CPP)', contagem: 'corridos', materia: 'penal', base: 'CPP, art. 798, aplicado ao JECrim (Lei 9.099/95, art. 92): dias corridos' },
  eca: { rotulo: 'Infância e juventude (ECA)', contagem: 'corridos', materia: 'eca', base: 'ECA, art. 152, § 2º: dias corridos, sem prazo em dobro' },
  administrativo: { rotulo: 'Administrativo e trânsito (Lei 9.784)', contagem: 'corridos', materia: 'administrativo', base: 'Lei 9.784/99, art. 66: dias corridos; vencimento em dia sem expediente prorroga (§ 1º)' },
};

export const MARCOS = {
  disponibilizacao: { rotulo: 'Disponibilização no DJEN', campo: 'Data da disponibilização' },
  publicacao: { rotulo: 'Publicação (DJEN ou DJe)', campo: 'Data da publicação' },
  leitura: { rotulo: 'Intimação eletrônica lida no sistema', campo: 'Data em que foi aberta (leitura)' },
  tacita: { rotulo: 'Intimação eletrônica não lida (10 dias)', campo: 'Data do envio pelo sistema' },
  juntada: { rotulo: 'Juntada do AR ou do mandado', campo: 'Data da juntada aos autos' },
  audiencia: { rotulo: 'Intimação em audiência ou cartório', campo: 'Data da audiência ou da ciência' },
  inicio: { rotulo: 'Outro: já sei o 1º dia da contagem', campo: '1º dia da contagem' },
};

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

export function calcular({ data, disponibilizacao, marco = 'disponibilizacao', dias, contagem, ramo = 'civel', cal, suspensao = true }) {
  data = data || disponibilizacao;
  if (!data || !dias || Number(dias) < 1) return null;
  const R = RAMOS[ramo] || RAMOS.civel; contagem = contagem || R.contagem;
  const alertas = [...cal.alertas], passos = [], pulados = [];
  if (contagem !== R.contagem) alertas.unshift(`Atenção: em ${R.rotulo} a contagem é em dias ${R.contagem} (${R.base.split(':')[0]}).`);
  if (suspensao) cal.suspensoes.filter(s => s.confirmar).forEach(s => alertas.push(`${s.nome}: suspensão a confirmar.`));
  const util = d => { const w = d.getUTCDay(); return w !== 0 && w !== 6 && !cal.fechados.has(iso(d)); };
  const suspenso = d => suspensao && cal.suspensoes.some(s => iso(d) >= s.de && iso(d) <= s.ate);
  const proxUtil = d => { let x = soma(d, 1); while (!util(x)) x = soma(x, 1); return x; };
  const utilOuProx = d => (util(d) ? d : proxUtil(d));
  const motivo = d => cal.fechados.get(iso(d)) || (d.getUTCDay() === 0 ? 'domingo' : d.getUTCDay() === 6 ? 'sábado' : suspenso(d) ? 'suspensão' : '');

  const d0 = dia(data);
  let marcoEf, inicio;
  if (marco === 'disponibilizacao') {
    marcoEf = proxUtil(d0); inicio = proxUtil(marcoEf);
    passos.push(`Disponibilizada em ${bre(d0)}`, `publicada em ${bre(marcoEf)}`);
  } else if (marco === 'tacita') {
    const dez = soma(d0, 10); marcoEf = utilOuProx(dez); inicio = proxUtil(marcoEf);
    passos.push(`Enviada em ${bre(d0)}`, `ciência tácita em ${bre(marcoEf)}${iso(marcoEf) !== iso(dez) ? ` (o 10º dia, ${bre(dez)}, não é útil)` : ''}`);
    alertas.push('Ciência tácita: se a intimação foi aberta antes dos 10 dias, use "lida no sistema" com a data da leitura.');
  } else if (marco === 'leitura') {
    marcoEf = utilOuProx(d0); inicio = proxUtil(marcoEf);
    passos.push(`Aberta em ${bre(d0)}${iso(marcoEf) !== iso(d0) ? `, considerada em ${bre(marcoEf)} (dia não útil)` : ''}`);
  } else if (marco === 'inicio') {
    marcoEf = d0; inicio = utilOuProx(d0);
    if (iso(inicio) !== iso(d0)) alertas.push('O 1º dia informado não é útil: a contagem foi para o 1º dia útil seguinte.');
  } else {
    marcoEf = d0; inicio = proxUtil(d0);
    passos.push(`${marco === 'publicacao' ? 'Publicada' : marco === 'juntada' ? 'Juntada' : 'Intimação'} em ${bre(d0)}`);
    if (!util(d0)) alertas.push('A data do marco não é dia útil: confira se está certa.');
  }

  // suspensão no início empurra o começo da contagem
  while (suspenso(inicio) || !util(inicio)) inicio = proxUtil(inicio);
  passos.push(`contagem a partir de ${bre(inicio)}`);

  let x = inicio, n = 0;
  if (contagem === 'úteis') {
    for (;;) { if (util(x) && !suspenso(x)) { n++; if (n === Number(dias)) break; } else pulados.push(x); x = soma(x, 1); }
  } else {
    for (;;) { if (!suspenso(x)) { n++; if (n === Number(dias)) break; } else pulados.push(x); x = soma(x, 1); }
    const orig = x; while (!util(x)) x = soma(x, 1);   // vencimento em dia sem expediente prorroga (CPC, art. 224, § 1º)
    if (iso(orig) !== iso(x)) passos.push(`o ${dias}º dia (${bre(orig)}) não é útil: prorroga`);
  }
  const v = iso(x);
  passos.push(`${dias} dias ${contagem}: vence em ${bre(x)}`);

  // dias não úteis do período, com o nome do feriado (ignora fins de semana comuns, para não poluir)
  const feriadosNoPeriodo = pulados.filter(d => cal.fechados.has(iso(d))).map(d => `${brd(iso(d))} ${cal.fechados.get(iso(d))}`);
  const teveSusp = pulados.some(d => suspenso(d));
  cal.incertos.filter(f => f.data >= iso(inicio) && f.data <= v)
    .forEach(f => alertas.push(`${brd(f.data)} (${f.nome}): data a confirmar, contada como dia útil.`));
  if (ramo !== 'administrativo' && (v.slice(5) >= '12-20' || v.slice(5) <= '01-06')) alertas.push('Vencimento perto do recesso forense: conferir o expediente.');
  return { base: R.base, marco: iso(marcoEf), publicacao: iso(marcoEf), inicio: iso(inicio), vencimento: v, passos, feriados: feriadosNoPeriodo, suspensao: teveSusp, alertas, motivo };
}
