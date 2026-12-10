import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { SUPABASE_URL, SUPABASE_KEY, OAB, GOOGLE_CLIENT_ID, SITE_URL } from './config.js';
import { calendario, calcular, MARCOS, RAMOS } from './prazos.js?v=20261203g';

// o link de recuperação de senha volta com #...type=recovery: guardar antes que o Supabase limpe o endereço
let recuperando = /type=recovery/.test(location.hash);
// pedido ao banco recusado com a tela aberta: conferir se o login caiu (sem login nada é salvo)
const vigiaLogin = async (url, opt) => { const r = await fetch(url, opt); if (r.status === 401 && String(url).includes('/rest/')) setTimeout(conferirLogin, 0); return r; };
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: vigiaLogin } });
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const br = s => (s ? s.slice(0, 10).split('-').reverse().join('/') : '');
const somaDias = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dataHora = s => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');
const localDT = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const iniciais = n => String(n || '?').trim().split(/\s+/).filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase();

const est = { perfil: null, prazos: [], intim: [], aud: [], perfis: [], clientes: [], procs: [], tarefas: [], lanc: [], filtroC: 'ativos', ordemC: 'nome', buscaC: '', filtroP: 'abertos', filtroI: 'a analisar', feriados: null, emailPendente: '' };

// ---------- mensagens de erro em português ----------
function traduz(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(m)) return 'E-mail ainda não confirmado.';
  if (/expired|invalid.*otp|Token has expired/i.test(m)) return 'Código inválido ou vencido. Peça um novo.';
  if (/Invalid TOTP|invalid.*code/i.test(m)) return 'Código do aplicativo incorreto. Confira a hora do celular e tente de novo.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Aguarde alguns minutos.';
  if (/Password should|weak_password/i.test(m)) return 'Senha fraca: use 10 caracteres ou mais, com maiúscula, minúscula, número e caractere especial.';
  if (/already registered/i.test(m)) return 'Este e-mail já tem cadastro. Use "Entrar".';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão. Confira a internet.';
  return m || 'Algo deu errado.';
}
const erro = (el, e) => { const p = el.querySelector('[data-erro]'); if (p) p.textContent = e ? traduz(e) : ''; };
async function ocupado(btn, fn) { btn.disabled = true; try { return await fn(); } finally { btn.disabled = false; } }

// ---------- configurações (tema) ----------
function aplicaTema() {
  const t = document.documentElement.dataset.tema === 'escuro' ? 'escuro' : '';
  $$('#dCfg input[name=tema]').forEach(r => (r.checked = r.value === t));
}
$$('#dCfg input[name=tema]').forEach(r => r.addEventListener('change', () => {
  if (r.value) document.documentElement.dataset.tema = r.value; else delete document.documentElement.dataset.tema;
  try { localStorage.setItem('tema', r.value); } catch {}
}));
document.addEventListener('click', e => {
  const b = e.target.closest('[data-acao]'); if (!b) return;
  if (b.dataset.acao === 'config') { aplicaTema(); sb.auth.getUser().then(({ data }) => ($('#cfgEmail').textContent = data?.user?.email || '')); $('#dCfg').showModal(); }
  if (b.dataset.acao === 'ajuda') { aplicaTema(); abaCfg('ajuda'); $('#dCfg').showModal(); }
  if (b.dataset.acao === 'sair') sb.auth.signOut().then(() => passo('entrar'));
  if (b.dataset.acao === 'sair-site') { b.disabled = true; sb.auth.signOut().finally(() => location.replace(SITE_URL)); }
});

// ---------- mostrar ou esconder a senha ----------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-olho]'); if (!b) return;
  const i = b.parentElement.querySelector('input'); const ver = i.type === 'password';
  i.type = ver ? 'text' : 'password';
  b.setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha'); b.title = b.getAttribute('aria-label');
  b.classList.toggle('ativo', ver); i.focus();
});
aplicaTema();
function abaCfg(n) {
  $$('[data-cfga]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.cfga === n)));
  $$('[data-cfgp]').forEach(p => (p.hidden = p.dataset.cfgp !== n));
}
$$('[data-cfga]').forEach(b => b.addEventListener('click', () => abaCfg(b.dataset.cfga)));

async function conferirLogin() {
  if ($('#telaPainel').hidden) return;
  const { data: { session } } = await sb.auth.getSession();
  if (session || $('#telaPainel').hidden) return;
  passo('entrar'); erro($('#fEntrar'), 'O login caiu e a última alteração NÃO foi salva. Entre de novo e refaça.');
}

// ---------- telas de entrada ----------
function passo(nome) {
  $$('dialog[open]').forEach(d => d.close()); // janela aberta ficaria por cima da tela de entrada
  $('#telaPainel').hidden = true; $('#telaEntrada').hidden = false;
  $$('[data-passo]').forEach(el => { el.hidden = el.dataset.passo !== nome; erro(el, ''); });
  $$('[data-olho]').forEach(b => { const i = b.parentElement.querySelector('input'); i.type = 'password'; b.classList.remove('ativo'); b.setAttribute('aria-label', 'Mostrar senha'); b.title = 'Mostrar senha'; });
  if (nome === 'esqueci' && !$('#rEmail').value) $('#rEmail').value = $('#eEmail').value.trim();
  const f = $(`[data-passo="${nome}"] input`); if (f) f.focus();
}
$$('[data-ir]').forEach(b => b.addEventListener('click', () => passo(b.dataset.ir)));

$('#fEntrar').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    erro(f, '');
    const email = $('#eEmail').value.trim(), password = $('#eSenha').value;
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error && /Email not confirmed/i.test(error.message)) {
      est.emailPendente = email; await sb.auth.resend({ type: 'signup', email });
      $('#ceAlvo').textContent = email; return passo('codigoEmail');
    }
    if (error) return erro(f, error);
    $('#eSenha').value = '';
    rotear();
  });
});

// ---------- esqueci a senha ----------
$('#fEsqueci').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    erro(f, '');
    const { error } = await sb.auth.resetPasswordForEmail($('#rEmail').value.trim(), { redirectTo: location.origin + location.pathname });
    if (error) return erro(f, error);
    erro(f, 'Se o e-mail estiver cadastrado, o link chega em alguns minutos. Confira também o spam.');
  });
});
async function abrirNovaSenha() {
  recuperando = true;
  const { data: lf } = await sb.auth.mfa.listFactors();
  const temApp = (lf?.totp || []).length > 0;
  $('#nMfa').hidden = !temApp; $('#nCodigo').required = temApp;
  passo('novaSenha');
}
$('#fNovaSenha').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    erro(f, '');
    const password = $('#nSenha').value;
    if (password !== $('#nSenha2').value) return erro(f, 'As duas senhas não são iguais.');
    if (!(password.length >= 10 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password) && /[^A-Za-z0-9]/.test(password))) return erro(f, 'weak_password');
    if (!$('#nMfa').hidden) {
      const { data: lf } = await sb.auth.mfa.listFactors();
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: lf.totp[0].id, code: $('#nCodigo').value.trim() });
      if (error) return erro(f, error);
    }
    const { error } = await sb.auth.updateUser({ password });
    if (error) return erro(f, error);
    recuperando = false; $('#nSenha').value = $('#nSenha2').value = $('#nCodigo').value = '';
    await sb.auth.signOut(); passo('entrar');
    erro($('#fEntrar'), 'Senha nova salva. Entre com ela.');
  });
});

$('#fCadastro').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    erro(f, '');
    const nome = $('#cNome').value.trim(), email = $('#cEmail').value.trim(), password = $('#cSenha').value;
    if (!(password.length >= 10 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password) && /[^A-Za-z0-9]/.test(password))) return erro(f, 'weak_password');
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { nome } } });
    if (error) return erro(f, error);
    if (data.user && data.user.identities && data.user.identities.length === 0) return erro(f, 'already registered');
    est.emailPendente = email; $('#ceAlvo').textContent = email; $('#cSenha').value = '';
    passo('codigoEmail');
  });
});

$('#fCodigoEmail').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const { error } = await sb.auth.verifyOtp({ email: est.emailPendente, token: $('#ceCodigo').value.trim(), type: 'signup' });
    if (error) return erro(f, error);
    $('#ceCodigo').value = ''; rotear();
  });
});
$('#ceReenviar').addEventListener('click', async e => {
  const f = $('#fCodigoEmail');
  const { error } = await sb.auth.resend({ type: 'signup', email: est.emailPendente });
  f.querySelector('[data-erro]').textContent = error ? traduz(error) : 'Código reenviado.';
});

let fatorNovo = null;
async function prepararMfaNovo() {
  const { data: lf } = await sb.auth.mfa.listFactors();
  for (const f of (lf?.all || []).filter(x => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Painel ' + new Date().toISOString().slice(0, 16) });
  if (error) { passo('mfaNovo'); return erro($('#fMfaNovo'), error); }
  fatorNovo = data.id;
  $('#mfaQr').src = data.totp.qr_code;
  $('#mfaSegredo').textContent = data.totp.secret;
  passo('mfaNovo');
}
$('#fMfaNovo').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fatorNovo, code: $('#mnCodigo').value.trim() });
    if (error) return erro(f, error);
    $('#mnCodigo').value = ''; rotear();
  });
});
$('#fMfa').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const { data: lf } = await sb.auth.mfa.listFactors();
    const fator = lf?.totp?.[0];
    if (!fator) return prepararMfaNovo();
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fator.id, code: $('#mCodigo').value.trim() });
    if (error) return erro(f, error);
    $('#mCodigo').value = ''; rotear();
  });
});

// ---------- roteamento: quem é, o que pode ver ----------
async function rotear() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return passo('entrar');
  if (recuperando) return abrirNovaSenha();
  const { data: perfil } = await sb.from('perfis').select('*').eq('id', session.user.id).maybeSingle();
  if (!perfil || !perfil.aprovado) return passo('aguardando');
  est.perfil = perfil;
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.currentLevel !== 'aal2') {
    const { data: lf } = await sb.auth.mfa.listFactors();
    return (lf?.totp || []).length ? passo('mfa') : prepararMfaNovo();
  }
  abrirPainel();
}

// ---------- painel ----------
function aba(nome) {
  $$('[data-aba]').forEach(b => (b.dataset.aba === nome ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $$('[data-sec]').forEach(s => (s.hidden = s.dataset.sec !== nome));
  $('#lateral').classList.remove('aberta'); $('#abreMenu').setAttribute('aria-expanded', 'false');
  window.scrollTo(0, 0);
}
$('#abreMenu').addEventListener('click', e => { const a = $('#lateral').classList.toggle('aberta'); e.currentTarget.setAttribute('aria-expanded', String(a)); });
$$('[data-aba]').forEach(b => b.addEventListener('click', () => aba(b.dataset.aba)));

async function abrirPainel() {
  $('#telaEntrada').hidden = true; $('#telaPainel').hidden = false;
  const p = est.perfil, adm = p.papel === 'adm';
  $('#euNome').textContent = p.nome || p.email;
  $('#euPapel').textContent = adm ? 'Titular' : ((p.funcoes || []).join(', ') || 'Membro');
  $('#euAv').innerHTML = adm ? '<img src="img/renan-rosto.webp" alt="">' : esc(iniciais(p.nome || p.email));
  $('#abaUsuarios').hidden = !adm; $('#abaFin').hidden = !podeFin(); $('#abaLixo').hidden = !adm;
  if (adm) sb.rpc('limpa_lixeira').then(() => {}, () => {});
  if (!est.feriados) est.feriados = await fetch('feriados.json').then(r => r.json()).catch(() => ({}));
  await carregar();
}

async function carregar() {
  const adm = est.perfil.papel === 'adm';
  { const eq = await sb.rpc('equipe'); est.equipe = eq.data || []; }
  const [p, i, a, u, c, pr, t, l] = await Promise.all([
    sb.from('prazos').select('*').is('apagado_em', null).order('vencimento'),
    sb.from('intimacoes').select('*').is('apagado_em', null).order('disponibilizacao', { ascending: false }).limit(400),
    sb.from('audiencias').select('*').is('apagado_em', null).order('quando'),
    adm ? sb.from('perfis').select('*').order('criado_em') : Promise.resolve({ data: [] }),
    sb.from('clientes').select('*').is('apagado_em', null).order('nome'),
    sb.from('processos').select('*').is('apagado_em', null).order('numero'),
    sb.from('tarefas').select('*').is('apagado_em', null).order('criado_em'),
    podeFin() ? sb.from('lancamentos').select('*').is('apagado_em', null).order('vencimento') : Promise.resolve({ data: [] }),
  ]);
  for (const r of [p, i, a, u, c, pr, t, l]) if (r.error) console.error(r.error);
  est.prazos = p.data || []; est.intim = i.data || []; est.aud = a.data || []; est.perfis = u.data || [];
  if (gLigado()) await lerGoogle();
  est.clientes = c.data || []; est.procs = pr.data || []; est.tarefas = t.data || []; est.lanc = l.data || [];
  desenhaPrazos(); desenhaIntim(); desenhaAud(); desenhaUsuarios(); desenhaClientes(); desenhaTarefas(); desenhaFinanceiro(); desenhaAgenda(); desenhaConcluidas(); desenhaGeral(); desenhaMetricas();
  if (adm) carregarLixeira();
  carregarNotif(); carregarMov(); ouvirAoVivo();
}

// prazos
const fimSemana = () => { const d = new Date(hojeISO() + 'T12:00:00Z'); const w = d.getUTCDay(); return somaDias(hojeISO(), w <= 5 ? 5 - w : 6); };
const filtrosP = {
  vencidos: x => !x.cumprido_em && x.vencimento < hojeISO(),
  hoje: x => !x.cumprido_em && x.vencimento === hojeISO(),
  semana: x => !x.cumprido_em && x.vencimento >= hojeISO() && x.vencimento <= fimSemana(),
  abertos: x => !x.cumprido_em,
  cumpridos: x => !!x.cumprido_em,
};
const nomesP = { vencidos: 'Vencidos', hoje: 'Fatais', semana: 'Até sexta', abertos: 'Todos em aberto', cumpridos: 'Cumpridos' };

function linkAgenda(x) {
  const d = x.vencimento.replaceAll('-', ''), d2 = somaDias(x.vencimento, 1).replaceAll('-', '');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `Prazo: ${x.ato} (${x.cliente})`, dates: `${d}/${d2}`, details: [x.processo, x.juizo, x.observacao].filter(Boolean).join('\n') });
  return 'https://calendar.google.com/calendar/render?' + q;
}

function desenhaPrazos() {
  const urg = est.prazos.filter(x => !x.cumprido_em && x.vencimento <= hojeISO()).length;
  $('#bPrazos').hidden = !urg; $('#bPrazos').textContent = urg;
  $('#filtrosPrazos').innerHTML = Object.keys(filtrosP).map(k =>
    `<button type="button" data-fp="${k}" aria-pressed="${est.filtroP === k}">${nomesP[k]}<span class="n num">${est.prazos.filter(filtrosP[k]).length}</span></button>`).join('');
  const adm = est.perfil.papel === 'adm', hoje = hojeISO();
  const lista = est.prazos.filter(filtrosP[est.filtroP]);
  if (est.filtroP === 'cumpridos') lista.reverse();
  $('#listaPrazos').innerHTML = lista.length ? lista.map(x => {
    const cls = x.cumprido_em ? 'feito' : x.vencimento < hoje ? 'vencido' : x.vencimento === hoje ? 'hoje' : '';
    const selo = x.cumprido_em ? '<span class="selo f">cumprido</span>' : x.vencimento < hoje ? '<span class="selo v">vencido</span>' : x.vencimento === hoje ? '<span class="selo h">fatal</span>' : '';
    return `<div class="item ${cls}">
      <div class="data num">${br(x.vencimento)}<small>${esc(x.contagem === 'data fixa' ? 'data fixa' : x.dias ? `${x.dias} dias ${x.contagem}` : '')}</small></div>
      <div><b>${esc(x.ato)}</b><div class="meta"><span>${esc(x.cliente)}</span>${x.processo ? `<span class="num">${esc(x.processo)}</span>` : ''}${x.juizo ? `<span>${esc(x.juizo)}</span>` : ''}${x.ref_autos ? `<span>${esc(refTxt(x))}</span>` : ''}${selo}</div>${x.cumprido_em ? `<p class="conc-obs"><b>Cumprido em ${dataHora(x.cumprido_em)}${x.cumprido_por_nome ? ' por ' + esc(x.cumprido_por_nome) : ''}</b>${x.cumprimento_comentario ? '<br>' + esc(x.cumprimento_comentario) : ''}</p>` : ''}</div>
      <div class="acoes">
        ${x.cumprido_em ? `<button class="btn sec peq" data-p="reabrir" data-id="${x.id}">Reabrir</button>` : `<button class="btn ok peq" data-p="cumprir" data-id="${x.id}">Cumprido</button>`}
        <button class="btn sec peq" data-p="editar" data-id="${x.id}">Editar</button>
        <a class="btn sec peq" href="${esc(linkAgenda(x))}" target="_blank" rel="noopener noreferrer">Agenda</a>
        ${adm ? `<button class="btn nao peq" data-p="apagar" data-id="${x.id}">Apagar</button>` : ''}
      </div>
      ${x.observacao ? `<details><summary>Observação</summary><p>${esc(x.observacao)}</p></details>` : ''}
    </div>`;
  }).join('') : '<div class="vazio">Nada aqui.</div>';
}
$('#filtrosPrazos').addEventListener('click', e => { const b = e.target.closest('[data-fp]'); if (b) { est.filtroP = b.dataset.fp; desenhaPrazos(); } });

function confirmar({ titulo, texto, ok = 'Mover para a lixeira', perigo = false }) {
  return new Promise(res => {
    const d = $('#dConf');
    $('#cfTit').textContent = titulo; $('#cfTxt').textContent = texto; $('#cfOk').textContent = ok;
    $('#cfOk').className = 'btn ' + (perigo ? 'perigo' : 'pri');
    d.returnValue = ''; d.onclose = () => res(d.returnValue === 'sim');
    d.showModal(); $('#cfCancel').focus();
  });
}
async function confirmaDuplo(btn, titulo = 'Apagar este item?') {
  return confirmar({ titulo, texto: 'O item vai para a Lixeira e pode ser restaurado em até 30 dias. Depois disso, é excluído de vez.' });
}
let avisoT;
function avisoDesfazer(texto, desfazer) {
  $('#avisoTxt').textContent = texto; $('#avisoFlut').hidden = false;
  $('#avisoDesfazer').hidden = !desfazer;
  $('#avisoDesfazer').onclick = async () => { $('#avisoFlut').hidden = true; await desfazer(); await carregar(); };
  clearTimeout(avisoT); avisoT = setTimeout(() => ($('#avisoFlut').hidden = true), 8000);
}
async function paraLixeira(tabela, id) {
  const r = await sb.from(tabela).update({ apagado_em: new Date().toISOString() }).eq('id', id);
  if (!r.error) avisoDesfazer('Movido para a Lixeira.', est.perfil.papel === 'adm' ? () => sb.from(tabela).update({ apagado_em: null }).eq('id', id) : null);
  return r;
}

$('#listaPrazos').addEventListener('click', async e => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  const id = Number(b.dataset.id), x = est.prazos.find(p => p.id === id);
  if (b.dataset.p === 'editar') return abrirPrazo(x);
  if (b.dataset.p === 'apagar' && !(await confirmaDuplo(b, 'Apagar este prazo?'))) return;
  await ocupado(b, async () => {
    let r;
    if (b.dataset.p === 'cumprir') return abrirConcluir(x, 'prazo');
    if (b.dataset.p === 'reabrir') r = await sb.from('prazos').update({ cumprido_em: null }).eq('id', id);
    if (b.dataset.p === 'apagar') r = await paraLixeira('prazos', id);
    if (r?.error) alertaTopo(traduz(r.error));
    await carregar();
  });
});

function alertaTopo(t) { console.warn(t); const m = $('#djenMsg'); m.textContent = t; m.hidden = false; }

// diálogo de prazo
let editando = null, intimOrigem = null;
function comarcaDe(orgao = '', processo = '') {
  const o = orgao.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  if (/LAURO DE FREITAS/.test(o) || /8\.05\.0150$/.test(processo)) return 'Lauro de Freitas';
  if (/SALVADOR/.test(o) || /8\.05\.0001$/.test(processo)) return 'Salvador';
  return '';
}
function abrirPrazo(x = null, intim = null, base = null) {
  editando = x; intimOrigem = intim;
  const f = $('#fPrazo'); f.reset(); erro(f, '');
  $('#dPrazoTit').textContent = x ? 'Editar prazo' : 'Novo prazo';
  const v = x || {};
  $('#pCliente').value = v.cliente || (intim ? (intim.partes || '').split(';')[0] : '');
  $('#pProcesso').value = v.processo || intim?.processo || '';
  $('#pAto').value = v.ato || '';
  $('#pResp').innerHTML = '<option value="">Ninguém</option>' + pessoas().map(p => `<option value="${p.id}"${p.id === (x ? x.responsavel : est.perfil.id) ? ' selected' : ''}>${esc(p.nome || p.email)}</option>`).join('');
  $('#pJuizo').value = v.juizo || intim?.orgao || '';
  $('#pInicio').value = v.inicio || intim?.disponibilizacao || '';
  $('#pDias').value = v.dias || '';
  $('#pContagem').value = v.contagem || 'úteis';
  $('#pComarca').value = comarcaDe($('#pJuizo').value, $('#pProcesso').value) || 'Salvador';
  $('#pVenc').value = v.vencimento || ''; $('#pVenc').dataset.manual = v.vencimento ? '1' : '';
  $('#pMarco').value = v.marco || 'disponibilizacao';
  $('#pObs').value = v.observacao || '';
  $('#pCumpBloco').hidden = !v.cumprido_em;
  $('#pCumpEm').value = v.cumprido_em ? localDT(v.cumprido_em) : ''; $('#pCumpEm').max = localDT(new Date());
  $('#pCumpCom').value = v.cumprimento_comentario || ''; $('#pCumpPor').textContent = v.cumprido_por_nome || '';
  if (base) { $('#pCliente').value = base.cliente; $('#pProcesso').value = base.processo || ''; $('#pJuizo').value = base.juizo || ''; $('#pComarca').value = comarcaDe(base.juizo || '', base.processo || '') || 'Salvador'; }
  $('#pRamo').value = v.ramo || ramoDoJuizo($('#pJuizo').value) || 'civel'; $('#pRamo').dataset.manual = v.ramo ? '1' : '';
  if (!v.contagem) $('#pContagem').value = (RAMOS[$('#pRamo').value] || RAMOS.civel).contagem;
  $('#pSistema').value = v.sistema || sistemaDoProc($('#pProcesso').value) || '';
  const achado = !v.ref_autos && intim ? refDoTexto(intim.texto, $('#pSistema').value) : '';
  $('#pRef').value = v.ref_autos || achado || '';
  $('#pRefNota').textContent = achado ? 'Identificado no texto da intimação: confira.' : '';
  rotRef();
  sugerir(); histPrazo();
  $('#dPrazo').showModal();
}
function sugerir() {
  const s = $('#pSugestao'), marco = $('#pMarco').value, venc = $('#pVenc');
  $('#pInicioRot').textContent = (MARCOS[marco] || MARCOS.disponibilizacao).campo;
  const ramo = RAMOS[$('#pRamo').value] || RAMOS.civel, cal = calendario(est.feriados || {}, $('#pComarca').value, ramo.materia);
  const susp = cal.suspensoes[0];
  $('#pSuspRot').hidden = !susp;
  if (susp) { const lei = (susp.nome.match(/\(([^)]*)\)/) || [])[1]; $('#pSuspTxt').textContent = `Aplicar a suspensão de 20/12 a 20/01${lei ? ' (' + lei + ')' : ''}${susp.confirmar ? ', a confirmar' : ''}${ramo.materia === 'penal' ? '. Desmarque se houver réu preso, Lei Maria da Penha ou medida urgente' : ''}`; }
  if ($('#pContagem').value === 'data fixa') { s.textContent = 'Data fixa: informe o vencimento.'; return; }
  const r = calcular({
    data: $('#pInicio').value, marco, dias: $('#pDias').value, contagem: $('#pContagem').value,
    ramo: $('#pRamo').value, cal, suspensao: $('#pSuspensao').checked,
  });
  if (!r) { s.textContent = 'Preencha a data e os dias de prazo: o vencimento é calculado na hora.'; return; }
  const manual = venc.dataset.manual === '1' && venc.value && venc.value !== r.vencimento;
  if (!manual) { venc.value = r.vencimento; venc.dataset.manual = ''; }
  s.innerHTML = `<div>Vencimento calculado: <b class="num">${br(r.vencimento)}</b></div>
    <div class="calc-passos">${r.passos.map(esc).join(' → ')}</div><div class="calc-fer">Regra: ${esc(r.base)}.</div>` +
    (r.feriados.length ? `<div class="calc-fer">Feriados no período: ${r.feriados.map(esc).join('; ')}</div>` : '') +
    (r.suspensao ? '<div class="calc-fer">Contagem suspensa entre 20/12 e 20/01 (CPC, art. 220).</div>' : '') +
    (r.alertas.length ? `<div class="calc-al">${r.alertas.map(esc).join('<br>')}</div>` : '') +
    (manual ? `<div class="calc-al">Vencimento ajustado à mão para ${br(venc.value)}. <button class="link" type="button" id="usarSug">Voltar ao calculado</button></div>` : '');
  const u = $('#usarSug'); if (u) u.onclick = () => { venc.value = r.vencimento; venc.dataset.manual = ''; sugerir(); };
}
// mudou marco, data, dias, contagem, comarca ou suspensão: o vencimento volta a ser o calculado
['#pMarco', '#pInicio', '#pDias', '#pContagem', '#pComarca', '#pSuspensao', '#pJuizo'].forEach(s => $(s).addEventListener(s === '#pJuizo' ? 'change' : 'input', () => { $('#pVenc').dataset.manual = ''; sugerir(); }));
$('#pMarco').addEventListener('change', () => { $('#pVenc').dataset.manual = ''; sugerir(); });
// ramo: ajusta a contagem padrão; se ninguém escolheu o ramo, deduz pelo juízo
// ID (PJe) ou evento (PROJUDI, eproc): sistema deduzido pelo número do processo (CNJ: J.TR)
function sistemaDoProc(n = '') {
  const m = String(n).match(/^(\d)\d{6}-?\d{2}\.?\d{4}\.?(\d)\.?(\d{2})/); if (!m) return '';
  const [, d1, j, tr] = m;
  if (j === '8' && tr === '05') return d1 === '8' ? 'PJe' : d1 === '0' ? 'PROJUDI' : '';   // TJBA
  if (j === '8' && tr === '25') return 'eproc';                                           // TJSE
  if (j === '4' && (tr === '02' || tr === '04')) return 'eproc';                          // TRF2, TRF4
  if (j === '5' || (j === '4' && tr === '01')) return 'PJe';                              // Justiça do Trabalho, TRF1
  return '';
}
function refDoTexto(t = '', sis = '') {
  const id = String(t).match(/\bId\.?\s*:?\s*(\d{6,12})\b/i), ev = String(t).match(/\bev(?:ento|\.)\s*(?:n[ºo.]*\s*)?(\d{1,4})\b/i);
  return sis === 'PJe' ? (id?.[1] || '') : (ev?.[1] || id?.[1] || '');
}
function rotRef() { const s = $('#pSistema').value; $('#pRefRot').textContent = s === 'PJe' ? 'ID do documento (PJe)' : s === 'PROJUDI' || s === 'eproc' ? `Evento (${s})` : 'ID ou evento do ato'; }
function refTxt(x) { return !x.ref_autos ? '' : x.sistema === 'PJe' ? `ID ${x.ref_autos}` : x.sistema === 'PROJUDI' || x.sistema === 'eproc' ? `ev. ${x.ref_autos} (${x.sistema})` : x.ref_autos; }
$('#pSistema').addEventListener('change', rotRef);
$('#pProcesso').addEventListener('change', () => { if (!$('#pSistema').value) { $('#pSistema').value = sistemaDoProc($('#pProcesso').value); rotRef(); } });
function ramoDoJuizo(j = '') {
  if (/trabalh|\btrt\b|\bvt\b/i.test(j)) return 'trabalhista';
  if (/jecrim|juizado especial criminal/i.test(j)) return 'jecrim';
  if (/crim|viol[eê]ncia dom|j[uú]ri|execu[cç][aã]o penal/i.test(j)) return 'penal';
  if (/inf[aâ]ncia|juventude|\beca\b/i.test(j)) return 'eca';
  if (/juizado|vsje|\bjec\b|turma recursal/i.test(j)) return 'juizado_civel';
  if (/detran|jari|cetran|transalvador|administrativ/i.test(j)) return 'administrativo';
  return '';
}
function aplicaRamo() { const r = RAMOS[$('#pRamo').value]; if (r && $('#pContagem').value !== 'data fixa') $('#pContagem').value = r.contagem; $('#pSuspensao').checked = true; $('#pVenc').dataset.manual = ''; sugerir(); }
$('#pRamo').addEventListener('change', () => { $('#pRamo').dataset.manual = '1'; aplicaRamo(); });
$('#pJuizo').addEventListener('change', () => { if ($('#pRamo').dataset.manual) return; const r = ramoDoJuizo($('#pJuizo').value); if (r && r !== $('#pRamo').value) { $('#pRamo').value = r; aplicaRamo(); } });
$('#pVenc').addEventListener('input', () => { $('#pVenc').dataset.manual = '1'; sugerir(); });
function histPrazo() { mostraHist('#pHist', { processo: $('#pProcesso').value, cliente: $('#pCliente').value }, editando ? { tipo: 'prazo', id: editando.id } : {}); }
['#pProcesso', '#pCliente'].forEach(s => $(s).addEventListener('change', histPrazo));
$('#novoPrazo').addEventListener('click', () => abrirPrazo());
$$('[data-fechar]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
// botão de fechar (×) no canto de cima de toda janela que ainda não tem um "Fechar" no topo
$$('dialog').forEach(d => {
  if (d.querySelector('.cfg-topo')) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'fechar-x'; b.setAttribute('aria-label', 'Fechar'); b.title = 'Fechar (Esc)'; b.textContent = '×';
  b.addEventListener('click', () => d.close());
  d.prepend(b);
});

$('#fPrazo').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const reg = {
      cliente: $('#pCliente').value.trim(), processo: $('#pProcesso').value.trim() || null, ato: $('#pAto').value.trim(),
      juizo: $('#pJuizo').value.trim() || null, inicio: $('#pInicio').value || null, marco: $('#pMarco').value, ramo: $('#pRamo').value, sistema: $('#pSistema').value || null, ref_autos: $('#pRef').value.trim() || null, dias: Number($('#pDias').value) || null,
      contagem: $('#pContagem').value, vencimento: $('#pVenc').value, observacao: $('#pObs').value.trim() || null, responsavel: $('#pResp').value || null,
    };
    if (editando?.cumprido_em) { reg.cumprido_em = new Date($('#pCumpEm').value || editando.cumprido_em).toISOString(); reg.cumprimento_comentario = $('#pCumpCom').value.trim() || null; }
    let r;
    if (editando) r = await sb.from('prazos').update(reg).eq('id', editando.id);
    else r = await sb.from('prazos').insert({ ...reg, origem: intimOrigem ? 'DJEN' : 'manual', intimacao_id: intimOrigem?.id || null });
    if (r.error) return erro(f, r.error);
    if (intimOrigem) await sb.from('intimacoes').update({ situacao: 'prazo lançado' }).eq('id', intimOrigem.id);
    if (!editando && $('#pGoogle').checked && gLigado()) { try { await gravarNoGoogle(eventoPrazo(reg)); } catch (err) { return erro(f, 'Prazo salvo no painel, mas não no Google: ' + traduz(err)); } }
    $('#dPrazo').close(); await carregar();
  });
});

// intimações
// nome só em maiúsculas vira "Nome Sobrenome" na tela (o cadastro não muda)
const nomeBonito = n => n !== n.toUpperCase() ? n : n.toLowerCase().split(' ').map(p => /^(de|da|do|das|dos|e)$/.test(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
function tituloProc(numero) {
  const p = soDig(numero) && est.procs.find(q => soDig(q.numero) === soDig(numero)), c = p && est.clientes.find(k => k.id === p.cliente_id);
  return `${c ? esc(nomeBonito(c.nome)) : 'Sem cadastro'} · <span class="num">${esc(numero || 'sem número')}</span>`;
}
const nomesI = { 'a analisar': 'A analisar', 'prazo lançado': 'Prazo lançado', 'sem providência': 'Sem providência', todas: 'Todas' };
function desenhaIntim() {
  const n = est.intim.filter(x => x.situacao === 'a analisar').length;
  $('#bIntim').hidden = !n; $('#bIntim').textContent = n;
  $('#nPub').textContent = n || '';
  $('#filtrosIntim').innerHTML = Object.keys(nomesI).map(k =>
    `<button type="button" data-fi="${k}" aria-pressed="${est.filtroI === k}">${nomesI[k]}<span class="n num">${k === 'todas' ? est.intim.length : est.intim.filter(x => x.situacao === k).length}</span></button>`).join('');
  const faltam = est.intim.filter(x => !tarDaIntim(x)).length;
  $('#tarFaltam').hidden = true; $('#tarFaltam').textContent = `Criar as tarefas que faltam (${faltam})`;
  const lista = est.intim.filter(x => est.filtroI === 'todas' || x.situacao === est.filtroI);
  $('#listaIntim').innerHTML = lista.length ? lista.map(x => `<div class="item">
      <div class="data num">${br(x.disponibilizacao)}<small>${esc(x.tribunal || x.origem)}</small></div>
      <div><b>${tituloProc(x.processo)}</b><div>${esc(x.tipo || 'Comunicação')}</div>
        <div class="meta"><span>${esc(x.orgao || '')}</span>${x.partes ? `<span>${esc(x.partes)}</span>` : ''}<span class="selo ${x.situacao === 'a analisar' ? 'h' : 'o'}">${esc(x.situacao)}</span>${x.assumido_por ? `<span class="selo o">em análise por ${esc(nomeDe(x.assumido_por))}</span>` : ''}</div></div>
      <div class="acoes">
        ${sugereVinculo(x.processo, x.partes)}
        ${x.situacao === 'a analisar' ? `<button class="btn pri peq" data-i="lancar" data-id="${x.id}">Lançar prazo</button><button class="btn sec peq" data-i="sem" data-id="${x.id}">Sem providência</button>` : `<button class="btn sec peq" data-i="voltar" data-id="${x.id}">Voltar para análise</button>`}
        ${x.situacao === 'a analisar' && x.assumido_por !== est.perfil.id ? `<button class="btn sec peq" data-i="assumir" data-id="${x.id}">Assumir</button>` : ''}
        ${tarDaIntim(x) ? `<button class="btn sec peq" data-i="vertar" data-id="${x.id}">Ver tarefa</button>` : `<button class="btn sec peq" data-i="criartar" data-id="${x.id}">Criar tarefa</button>`}
      </div>
      <details><summary>Ler o texto</summary><p>${esc(x.texto || '')}</p></details>
    </div>`).join('') : '<div class="vazio">Nenhuma intimação nesta lista.</div>';
}
$('#filtrosIntim').addEventListener('click', e => { const b = e.target.closest('[data-fi]'); if (b) { est.filtroI = b.dataset.fi; desenhaIntim(); } });
$('#listaIntim').addEventListener('click', async e => {
  const b = e.target.closest('[data-i]'); if (!b) return;
  const id = Number(b.dataset.id), x = est.intim.find(i => i.id === id);
  if (b.dataset.i === 'lancar') return abrirPrazo(null, x);
  if (b.dataset.i === 'vertar') return abrirDetalheTar(tarDaIntim(x));
  if (b.dataset.i === 'assumir') return ocupado(b, async () => { const r = await sb.from('intimacoes').update({ assumido_por: est.perfil.id }).eq('id', id); if (r.error) alertaTopo(traduz(r.error)); await carregar(); });
  if (b.dataset.i === 'criartar') return tarefaDaIntim(x);
  await ocupado(b, async () => {
    const situacao = b.dataset.i === 'sem' ? 'sem providência' : 'a analisar';
    const r = await sb.from('intimacoes').update({ situacao }).eq('id', id);
    if (r.error) alertaTopo(traduz(r.error));
    await carregar();
  });
});

// busca no DJEN (API pública do CNJ, chamada pelo navegador)
$('#buscarDjen').addEventListener('click', e => ocupado(e.currentTarget, async () => {
  const msg = $('#djenMsg'); msg.hidden = false; msg.textContent = 'Consultando o DJEN...';
  const ultimas = est.intim.filter(x => x.origem === 'DJEN').map(x => x.disponibilizacao).sort();
  const de = ultimas.length ? somaDias(ultimas.at(-1), -2) : somaDias(hojeISO(), -10), ate = hojeISO();
  const itens = [];
  try {
    for (let pagina = 1; pagina <= 20; pagina++) {
      const q = new URLSearchParams({ numeroOab: OAB.numero, ufOab: OAB.uf, dataDisponibilizacaoInicio: de, dataDisponibilizacaoFim: ate, itensPorPagina: '100', pagina: String(pagina) });
      const r = await fetch('https://comunicaapi.pje.jus.br/api/v1/comunicacao?' + q, { headers: { accept: 'application/json' } });
      if (r.status === 429) throw new Error('O DJEN limitou as consultas. Tente de novo em alguns minutos.');
      if (!r.ok) throw new Error('O DJEN respondeu com erro ' + r.status + '.');
      const lote = (await r.json()).items || [];
      itens.push(...lote); if (lote.length < 100) break;
    }
  } catch (err) { msg.textContent = traduz(err); return; }
  const linhas = itens.map(it => ({
    origem: 'DJEN', djen_id: it.id, disponibilizacao: it.data_disponibilizacao, tribunal: it.siglaTribunal, orgao: it.nomeOrgao,
    processo: it.numeroprocessocommascara || it.numero_processo, tipo: it.tipoComunicacao,
    partes: (it.destinatarios || []).map(d => d.nome).filter(Boolean).join('; ').slice(0, 500),
    texto: String(it.texto || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
  }));
  const conhecidos = new Set(est.intim.map(x => x.djen_id));
  const novas = linhas.filter(l => !conhecidos.has(l.djen_id));
  if (novas.length) {
    const r = await sb.from('intimacoes').upsert(novas, { onConflict: 'djen_id', ignoreDuplicates: true });
    if (r.error) { msg.textContent = traduz(r.error); return; }
  }
  msg.textContent = `DJEN consultado de ${br(de)} a ${br(ate)}: ${itens.length} publicação(ões), ${novas.length} nova(s).`;
  est.filtroI = 'a analisar'; await carregar();
}));

// audiências
function desenhaAud() {
  const agora = new Date().toISOString(), adm = est.perfil.papel === 'adm';
  const futuras = est.aud.filter(x => x.quando >= agora), passadas = est.aud.filter(x => x.quando < agora).reverse().slice(0, 20);
  const linha = x => { const d = new Date(x.quando); return `<div class="item ${x.quando < agora ? 'feito' : ''}" data-aud-id="${x.id}">
    <div class="data num">${d.toLocaleDateString('pt-BR')}<small>${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small></div>
    <div><b>${esc(x.tipo)} · ${esc(x.cliente)}</b><div class="meta">${x.processo ? `<span class="num">${esc(x.processo)}</span>` : ''}${x.juizo ? `<span>${esc(x.juizo)}</span>` : ''}${x.formato ? `<span class="selo o">${esc(x.formato)}</span>` : ''}</div></div>
    <div class="acoes">${/^https:\/\//.test(x.link || '') ? `<a class="btn sec peq" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">Abrir sala</a>` : ''}${adm ? `<button class="btn nao peq" data-a="apagar" data-id="${x.id}">Apagar</button>` : ''}</div>
    ${x.observacao ? `<details><summary>Observação</summary><p>${esc(x.observacao)}</p></details>` : ''}</div>`; };
  $('#listaAud').innerHTML = (futuras.length ? futuras.map(linha).join('') : '<div class="vazio">Nenhuma audiência marcada.</div>') +
    (passadas.length ? `<div class="vazio">Anteriores</div>${passadas.map(linha).join('')}` : '');
}
$('#listaAud').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || !(await confirmaDuplo(b, 'Apagar esta audiência?'))) return;
  await ocupado(b, async () => { const r = await paraLixeira('audiencias', Number(b.dataset.id)); if (r.error) alertaTopo(traduz(r.error)); await carregar(); });
});
$('#novaAud').addEventListener('click', () => { $('#fAud').reset(); erro($('#fAud'), ''); $('#dAud').showModal(); });
$('#fAud').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const regA = {
      cliente: $('#aCliente').value.trim(), processo: $('#aProcesso').value.trim() || null, quando: new Date($('#aQuando').value).toISOString(),
      tipo: $('#aTipo').value.trim(), formato: $('#aFormato').value, juizo: $('#aJuizo').value.trim() || null,
      link: $('#aLink').value.trim() || null, observacao: $('#aObs').value.trim() || null,
    };
    const r = await sb.from('audiencias').insert(regA);
    if (r.error) return erro(f, r.error);
    if ($('#aGoogle').checked && gLigado()) { try { await gravarNoGoogle(eventoAud(regA)); } catch (err) { return erro(f, 'Audiência salva no painel, mas não no Google: ' + traduz(err)); } }
    $('#dAud').close(); await carregar();
  });
});

// usuários (só adm)
function desenhaUsuarios() {
  if (est.perfil.papel !== 'adm') return;
  const pend = est.perfis.filter(p => !p.aprovado), membros = est.perfis.filter(p => p.aprovado);
  $('#bUsu').hidden = !pend.length; $('#bUsu').textContent = pend.length;
  const pessoa = (p, acoes) => `<div class="item"><div class="av">${p.papel === 'adm' ? '<img src="img/renan-rosto.webp" alt="">' : esc(iniciais(p.nome || p.email))}</div>
    <div><b>${esc(p.nome || '(sem nome)')}</b><div class="meta"><span>${esc(p.email)}</span>
      ${p.papel === 'adm' ? '<span class="selo o">administrador · e-mail e celular travados</span>' : ''}
      ${!p.aprovado ? (p.email_confirmado ? '<span class="selo f">e-mail confirmado</span>' : '<span class="selo h">e-mail não confirmado</span>') : ''}
      <span>desde ${br(p.criado_em)}</span></div></div>
    <div class="acoes">${acoes}</div></div>`;
  $('#listaPend').innerHTML = pend.length ? pend.map(p => pessoa(p,
    `${p.email_confirmado ? `<button class="btn ok peq" data-u="aprovar" data-id="${p.id}">Aprovar</button>` : ''}<button class="btn nao peq" data-u="remover" data-id="${p.id}">Recusar</button>`)).join('')
    : '<div class="vazio">Nenhum pedido de acesso.</div>';
  $('#listaMembros').innerHTML = membros.map(p => pessoa(p, p.papel === 'adm' ? '<span class="selo o">titular</span>' : `<div class="chips" data-funcoes="${p.id}">${FUNCOES.map(f => `<label><input type="checkbox" value="${f}"${(p.funcoes || []).includes(f) ? ' checked' : ''}> ${f}</label>`).join('')}</div><button class="btn nao peq" data-u="remover" data-id="${p.id}">Remover acesso</button>`)).join('');
}
$('#telaPainel').addEventListener('click', async e => {
  const b = e.target.closest('[data-u]'); if (!b) return;
  if (b.dataset.u === 'remover' && !(await confirmar({ titulo: 'Remover o acesso desta pessoa?', texto: 'Ela deixa de entrar no painel na hora. Para voltar, terá de pedir acesso de novo e ser aprovada.', ok: 'Remover acesso', perigo: true }))) return;
  await ocupado(b, async () => {
    const r = b.dataset.u === 'aprovar'
      ? await sb.from('perfis').update({ aprovado: true, aprovado_por: est.perfil.id, aprovado_em: new Date().toISOString() }).eq('id', b.dataset.id)
      : await sb.from('perfis').delete().eq('id', b.dataset.id);
    if (r.error) alertaTopo(traduz(r.error));
    await carregar();
  });
});

// ---------- clientes e processos ----------
const sem = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const soDig = t => String(t || '').replace(/\D/g, '');
const anoDe = n => soDig(n).slice(9, 13);
const procsDe = c => est.procs.filter(p => p.cliente_id === c.id)
  .sort((a, b) => (a.situacao === 'Em andamento' ? 0 : 1) - (b.situacao === 'Em andamento' ? 0 : 1) || anoDe(b.numero).localeCompare(anoDe(a.numero)));
function ligadosDe(c) {
  const nums = new Set(procsDe(c).map(p => soDig(p.numero)).filter(Boolean));
  const doCli = x => (x.processo && nums.has(soDig(x.processo))) || sem(x.cliente) === sem(c.nome) || (c.nome_completo && sem(x.cliente) === sem(c.nome_completo));
  const agora = new Date().toISOString();
  return {
    prazos: est.prazos.filter(x => !x.cumprido_em && doCli(x)).sort((a, b) => a.vencimento.localeCompare(b.vencimento)),
    aud: est.aud.filter(x => x.quando >= agora && doCli(x)),
  };
}
const filtrosC = {
  ativos: c => c.situacao === 'Ativo',
  varios: c => procsDe(c).length > 1,
  acompanhamento: c => ['Acompanhamento', 'Triagem', 'Pré-processual'].includes(c.situacao),
  encerrados: c => ['Encerrado', 'Não contratado'].includes(c.situacao),
  todos: () => true,
};
const nomesC = { ativos: 'Ativos', varios: 'Com vários processos', acompanhamento: 'Acompanhamento e triagem', encerrados: 'Encerrados', todos: 'Todos' };

function bateBusca(c, q) {
  if (!q) return true;
  const ps = procsDe(c);
  const alvo = sem([c.nome, c.nome_completo, c.areas.join(' '), c.resumo, c.telefone, c.email,
    ...ps.map(p => [p.numero, p.natureza, p.juizo, p.parte_contraria, p.contexto].join(' '))].join(' '));
  const qd = soDig(q);
  return sem(q).split(/\s+/).every(t => alvo.includes(t)) || (qd.length >= 5 && ps.some(p => soDig(p.numero).includes(qd)));
}

function cartaoProc(p, lig, adm) {
  const pp = lig.prazos.filter(x => soDig(x.processo) === soDig(p.numero));
  const aa = lig.aud.filter(x => soDig(x.processo) === soDig(p.numero));
  const meta = [p.natureza, p.juizo, p.parte_contraria && 'x ' + p.parte_contraria].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('');
  const ligados = pp.map(x => `<span class="selo ${x.vencimento <= hojeISO() ? 'v' : 'h'}">${esc(x.ato)} · ${br(x.vencimento)}</span>`).join(' ') + ' ' +
    aa.map(x => `<span class="selo o">${esc(x.tipo)} · ${new Date(x.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>`).join(' ');
  return `<div class="proc"><span class="n">${esc(p.numero)}</span>
    <span>${p.situacao !== 'Em andamento' ? `<span class="selo o">${esc(p.situacao)}</span> ` : ''}${emPreparo(p) ? `<button class="link" type="button" data-pr="protocolo" data-id="${p.id}"><b>registrar protocolo</b></button> · ` : ''}<button class="link" type="button" data-pr="editar" data-id="${p.id}">editar</button> · <button class="link" type="button" data-pr="prazo" data-id="${p.id}">prazo</button>${adm ? ` · <button class="link" type="button" data-pr="apagar" data-id="${p.id}">apagar</button>` : ''}</span>
    ${meta ? `<div class="meta">${meta}</div>` : ''}${trilhaProc(p)}
    ${p.contexto ? `<div class="meta">${esc(p.contexto)}</div>` : ''}
    ${pp.length || aa.length ? `<div class="ligados">${ligados}</div>` : ''}
  </div>`;
}

function cartaoCli(c, aberto, adm) {
  const ps = procsDe(c), lig = ligadosDe(c), prox = lig.prazos[0];
  const selos = c.areas.map(a => `<span class="chip">${esc(a)}</span>`).join('') +
    (c.situacao !== 'Ativo' ? `<span class="selo o">${esc(c.situacao)}</span>` : '') +
    (prox ? `<span class="selo ${prox.vencimento <= hojeISO() ? 'v' : 'h'}">prazo ${br(prox.vencimento)}</span>` : '') +
    (lig.aud.length ? `<span class="selo o">audiência ${new Date(lig.aud[0].quando).toLocaleDateString('pt-BR')}</span>` : '');
  return `<details class="cli" data-cli="${c.id}"${aberto ? ' open' : ''}>
    <summary><div class="av">${esc(iniciais(c.nome))}</div>
      <div><b>${esc(c.nome)}</b>${c.nome_completo && c.nome_completo !== c.nome ? ` <small class="meta" style="display:inline">${esc(c.nome_completo)}</small>` : ''}
        <div class="meta">${selos}</div></div>
      <span class="qtd">${ps.length} ${ps.length === 1 ? 'processo' : 'processos'}</span></summary>
    <div class="corpo">
      ${c.resumo ? `<p class="resumo">${esc(c.resumo)}</p>` : ''}
      ${c.telefone || c.email ? `<p class="resumo">${esc([c.telefone, c.email].filter(Boolean).join(' · '))}</p>` : ''}
      ${eventosDoCliente(c).length ? `<p class="resumo"><b>Na agenda:</b> ${eventosDoCliente(c).slice(0, 4).map(e => `<a class="link" href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">${esc(br(e.dia))} ${esc(e.hora)} · ${esc(e.titulo)}</a>`).join(' · ')}</p>` : ''}
      ${ps.length ? `<div class="procs">${ps.map(p => cartaoProc(p, lig, adm)).join('')}</div>` : '<p class="resumo">Nenhum processo cadastrado.</p>'}
      <div class="acoes">
        <button class="btn sec peq" type="button" data-cl="editar" data-id="${c.id}">Editar cliente</button>
        <button class="btn sec peq" type="button" data-cl="processo" data-id="${c.id}">Novo processo</button>
        <button class="btn sec peq" type="button" data-cl="prazo" data-id="${c.id}">Novo prazo</button>
        <button class="btn sec peq" type="button" data-cl="tarefa" data-id="${c.id}">Nova tarefa</button>
        ${adm ? `<button class="btn sec peq" type="button" data-cl="lanc" data-id="${c.id}">Lançamento</button>` : ''}
        ${adm ? `<button class="btn nao peq" type="button" data-cl="apagar" data-id="${c.id}">Apagar cliente</button>` : ''}
      </div>
    </div></details>`;
}

function desenhaClientes() {
  const q = est.buscaC.trim(), adm = est.perfil.papel === 'adm';
  $('#filtrosCli').innerHTML = Object.keys(filtrosC).map(k =>
    `<button type="button" data-fc="${k}" aria-pressed="${!q && est.filtroC === k}">${nomesC[k]}<span class="n num">${est.clientes.filter(filtrosC[k]).length}</span></button>`).join('') +
    `<button type="button" data-oc="${est.ordemC === 'nome' ? 'area' : 'nome'}" style="margin-left:auto">Organizar por ${est.ordemC === 'nome' ? 'área' : 'nome'}</button>`;
  const lista = est.clientes.filter(c => (q || filtrosC[est.filtroC](c)) && bateBusca(c, q));
  $('#cliInfo').textContent = `${est.clientes.length} clientes · ${est.procs.length} processos` + (q ? ` · ${lista.length} encontrado(s) em todos os clientes` : '');
  const grupos = new Map();
  for (const c of lista) {
    const g = est.ordemC === 'area' ? (c.areas[0] || 'Sem área') : (sem(c.nome)[0] || '#').toUpperCase();
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g).push(c);
  }
  const chaves = [...grupos.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  $('#listaCli').innerHTML = lista.length
    ? chaves.map(g => `<div class="grupo-t">${esc(g)}</div>` + grupos.get(g).map(c => cartaoCli(c, q && lista.length <= 3, adm)).join('')).join('')
    : '<div class="lista"><div class="vazio">Nenhum cliente nesta lista.</div></div>';
}
let buscaT;
$('#cliBusca').addEventListener('input', e => { clearTimeout(buscaT); buscaT = setTimeout(() => { est.buscaC = e.target.value; desenhaClientes(); }, 150); });
$('#filtrosCli').addEventListener('click', e => {
  const b = e.target.closest('[data-fc],[data-oc]'); if (!b) return;
  if (b.dataset.fc) { est.filtroC = b.dataset.fc; est.buscaC = ''; $('#cliBusca').value = ''; } else est.ordemC = b.dataset.oc;
  desenhaClientes();
});

let cliEd = null, procEd = null, procCli = null;
function abrirCli(c = null) {
  cliEd = c; const f = $('#fCli'); f.reset(); erro(f, '');
  $('#dCliTit').textContent = c ? 'Editar cliente' : 'Novo cliente';
  if (c) {
    $('#kNome').value = c.nome; $('#kCompleto').value = c.nome_completo || ''; $('#kTel').value = c.telefone || '';
    $('#kEmail').value = c.email || ''; $('#kAreas').value = c.areas.join(', '); $('#kSit').value = c.situacao; $('#kResumo').value = c.resumo || '';
  }
  $('#dCli').showModal();
}
function abrirProc(cliente, p = null) {
  procCli = cliente; procEd = p; procDaTarefa = false; const f = $('#fProc'); f.reset(); erro(f, ''); $('#qMsg').hidden = true;
  $('#dProcTit').textContent = (p ? 'Editar processo' : 'Novo processo') + ' · ' + cliente.nome;
  if (p) {
    $('#qNum').value = p.numero; $('#qSit').value = p.situacao; $('#qEtapa').value = p.etapa || 'Conhecimento'; $('#qNat').value = p.natureza || '';
    $('#qJuizo').value = p.juizo || ''; $('#qParte').value = p.parte_contraria || ''; $('#qCtx').value = p.contexto || '';
  }
  $('#dProc').showModal();
}
$('#novoCli').addEventListener('click', () => abrirCli());
$('#fCli').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const reg = {
      nome: $('#kNome').value.trim(), nome_completo: $('#kCompleto').value.trim() || null, telefone: $('#kTel').value.trim() || null,
      email: $('#kEmail').value.trim() || null, areas: $('#kAreas').value.split(',').map(a => a.trim()).filter(Boolean),
      situacao: $('#kSit').value, resumo: $('#kResumo').value.trim() || null,
    };
    const r = cliEd ? await sb.from('clientes').update(reg).eq('id', cliEd.id) : await sb.from('clientes').insert(reg);
    if (r.error) return erro(f, r.error);
    $('#dCli').close(); await carregar();
  });
});
$('#fProc').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const reg = {
      numero: $('#qNum').value.trim(), situacao: $('#qSit').value, etapa: $('#qEtapa').value, natureza: $('#qNat').value.trim() || null,
      juizo: $('#qJuizo').value.trim() || null, parte_contraria: $('#qParte').value.trim() || null, contexto: $('#qCtx').value.trim() || null,
    };
    if (djOk.has(soDig(reg.numero))) reg.datajud_em = new Date().toISOString();
    const r = procEd ? await sb.from('processos').update(reg).eq('id', procEd.id) : await sb.from('processos').insert({ ...reg, cliente_id: procCli.id });
    if (r.error) return erro(f, /duplicate|unique/i.test(r.error.message) ? 'Este processo já está cadastrado para o cliente.' : r.error);
    $('#dProc').close(); await carregar();
    if (procDaTarefa) { procDaTarefa = false; const novo = est.procs.find(x => x.cliente_id === procCli.id && x.numero === reg.numero) || est.procs.filter(x => x.cliente_id === procCli.id).sort((m, n) => n.id - m.id)[0]; procsTar(procCli.id, novo?.id || null); histTar(); }
  });
});
$('#listaCli').addEventListener('click', async e => {
  const b = e.target.closest('[data-cl],[data-pr]'); if (!b) return;
  e.preventDefault();
  const id = Number(b.dataset.id);
  if (b.dataset.cl) {
    const c = est.clientes.find(x => x.id === id);
    if (b.dataset.cl === 'editar') return abrirCli(c);
    if (b.dataset.cl === 'processo') return abrirProc(c);
    if (b.dataset.cl === 'tarefa') return abrirTar(null, { cliente_id: c.id, processo_id: procsDe(c)[0]?.id });
    if (b.dataset.cl === 'lanc') return abrirLanc(null, { cliente_id: c.id, processo_id: procsDe(c)[0]?.id, categoria: 'Parcela de honorários' });
    if (b.dataset.cl === 'prazo') { const p = procsDe(c)[0]; return abrirPrazo(null, null, { cliente: c.nome, processo: p?.numero, juizo: p?.juizo }); }
    if (b.dataset.cl === 'apagar') {
      if (!(await confirmaDuplo(b, 'Apagar este cliente?'))) return;
      return ocupado(b, async () => { const r = await paraLixeira('clientes', id); if (r.error) alertaTopo(traduz(r.error)); await carregar(); });
    }
    return;
  }
  const p = est.procs.find(x => x.id === id), c = est.clientes.find(x => x.id === p.cliente_id);
  if (b.dataset.pr === 'protocolo') return abrirProtocolo(p);
  if (b.dataset.pr === 'editar') return abrirProc(c, p);
  if (b.dataset.pr === 'prazo') return abrirPrazo(null, null, { cliente: c.nome, processo: p.numero, juizo: p.juizo });
  if (b.dataset.pr === 'apagar') {
    if (!(await confirmaDuplo(b, 'Apagar este processo?'))) return;
    const r = await paraLixeira('processos', id); if (r.error) alertaTopo(traduz(r.error)); await carregar();
  }
});

// ---------- painel geral: métricas, agenda, prioridade, produtividade, busca ----------
const diasAte = d => Math.round((new Date(d + 'T12:00:00Z') - new Date(hojeISO() + 'T12:00:00Z')) / 864e5);
const semanaDe = iso => { const d = new Date(iso); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

function desenhaGeral() {
  const h = hojeISO(), abertos = est.prazos.filter(x => !x.cumprido_em);
  const p = est.perfil, hora = new Date().getHours();
  $('#geralOla').textContent = `${hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'}, ${(p.nome || '').split(' ').slice(0, 2).join(' ')}`;
  $('#geralData').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  // métricas
  const em7 = somaDias(h, 7), ha30 = somaDias(h, -30);
  const cump30 = est.prazos.filter(x => x.cumprido_em && x.cumprido_em.slice(0, 10) >= ha30);
  const noPrazo = cump30.filter(x => x.cumprido_em.slice(0, 10) <= x.vencimento).length;
  const kpis = [
    { n: abertos.filter(x => x.vencimento < h).length, t: 'prazos vencidos', cls: 'v', ir: ['prazos', 'vencidos'] },
    { n: abertos.filter(x => x.vencimento === h).length, t: 'fatais hoje', cls: 'h', ir: ['prazos', 'hoje'] },
    { n: abertos.filter(x => x.vencimento > h && x.vencimento <= em7).length, t: 'nos próximos 7 dias', ir: ['prazos', 'abertos'] },
    { n: est.intim.filter(x => x.situacao === 'a analisar').length, t: 'intimações a analisar', ir: ['intimacoes'] },
    { n: est.aud.filter(x => x.quando.slice(0, 10) >= h && x.quando.slice(0, 10) <= em7).length, t: 'audiências na semana', ir: ['audiencias'] },
    { n: est.clientes.filter(c => c.situacao === 'Ativo').length, t: `clientes ativos · ${est.procs.filter(x => x.situacao === 'Em andamento').length} processos`, ir: ['clientes'] },
  ];
  $('#kpis').innerHTML = kpis.map((k, i) => `<button type="button" class="kpi ${k.n && k.cls ? k.cls : ''}" data-ir="${k.ir.join(':')}" style="--i:${i}">
    <b class="num" data-alvo="${k.n}">0</b><span>${esc(k.t)}</span></button>`).join('');
  $$('#kpis b[data-alvo]').forEach(b => contaAte(b, Number(b.dataset.alvo)));

  // agenda: próximos 14 dias (prazos + audiências do painel + Google Agenda, se ligado)
  const fim = somaDias(h, 14), itens = [];
  abertos.filter(x => x.vencimento <= fim).forEach(x => itens.push({ dia: x.vencimento < h ? h : x.vencimento, hora: '', tipo: x.vencimento < h ? 'vencido' : x.vencimento === h ? 'fatal' : 'prazo', abre: 'prazo:' + x.id, titulo: x.ato, sub: [x.cliente, x.processo].filter(Boolean).join(' · ') }));
  est.aud.filter(x => x.quando.slice(0, 10) >= h && x.quando.slice(0, 10) <= fim).forEach(x => { const d = new Date(x.quando); itens.push({ dia: x.quando.slice(0, 10), hora: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), tipo: 'audiência', abre: 'aud:' + x.id, titulo: `${x.tipo} · ${x.cliente}`, sub: [x.processo, x.juizo].filter(Boolean).join(' · ') }); });
  est.tarefas.filter(t => t.situacao !== 'feito' && t.prazo && t.prazo <= fim).forEach(t => { const c = est.clientes.find(x => x.id === t.cliente_id); itens.push({ dia: t.prazo < h ? h : t.prazo, hora: '', tipo: 'tarefa', abre: 'tarefa:' + t.id, titulo: t.titulo, sub: [c?.nome, t.prazo < h ? 'atrasada' : t.prazo === h ? 'fatal' : ''].filter(Boolean).join(' · ') }); });
  (est.google || []).filter(e => e.dia >= h && e.dia <= fim && !jaNoPainel(e)).forEach(e => itens.push(e));
  itens.sort((a, b) => (a.dia + (a.hora || '00:00')).localeCompare(b.dia + (b.hora || '00:00')));
  itens.splice(est.qtd?.ag || 10);
  const porDia = new Map(); itens.forEach(x => { if (!porDia.has(x.dia)) porDia.set(x.dia, []); porDia.get(x.dia).push(x); });
  $('#agendaGeral').innerHTML = porDia.size ? [...porDia].map(([dia, xs]) => {
    const d = new Date(dia + 'T12:00:00'), rot = dia === h ? 'Hoje' : dia === somaDias(h, 1) ? 'Amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
    return `<div class="ag-dia"><div class="ag-rot">${esc(rot)}</div><div>${xs.map(x => `<div class="ag-item t-${x.tipo.replace(/\W/g, '')}${x.abre || x.link ? ' clicavel' : ''}"${x.abre ? ` data-abre="${x.abre}" tabindex="0" role="button" title="Abrir"` : x.link ? ` data-link="${esc(x.link)}" tabindex="0" role="button" title="Abrir no Google Agenda"` : ''}>
      <span class="ag-hora num">${esc(x.hora || '')}</span><span class="ag-tipo">${esc(x.tipo)}</span>
      <div><b>${esc(x.titulo)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div>${x.link ? `<a class="link" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">abrir</a>` : ''}</div>`).join('')}</div></div>`;
  }).join('') : '<div class="vazio">Nada marcado nos próximos 14 dias.</div>';
  $('#agendaFonte').textContent = est.google ? 'Painel e Google Agenda' : 'Prazos e audiências do painel';

  // prioridade: prazos em aberto, mais urgentes primeiro (barra = urgência)
  const fila = abertos.slice().sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, est.qtd?.pri || 10);
  $('#prioridade').innerHTML = fila.length ? fila.map((x, i) => {
    const d = diasAte(x.vencimento), urg = Math.max(6, Math.min(100, 100 - Math.max(d, 0) * 6.5));
    const est_ = d < 0 ? ['v', `vencido há ${plural(-d, 'dia', 'dias')}`] : d === 0 ? ['h', 'fatal'] : d <= 5 ? ['h', `vence em ${plural(d, 'dia', 'dias')}`] : ['o', `vence em ${d} dias`];
    return `<div class="pri-l clicavel" style="--i:${i}" data-abre="prazo:${x.id}" tabindex="0" role="button" title="Abrir o prazo"><div class="pri-txt"><b>${esc(x.ato)}</b><small>${esc(x.cliente)} · ${br(x.vencimento)}</small></div>
      <div class="pri-barra" role="img" aria-label="${esc(est_[1])}"><span class="pri-fill ${est_[0]}" style="--w:${urg}%"></span></div><span class="selo ${est_[0]}">${esc(est_[1])}</span></div>`;
  }).join('') : '<div class="vazio">Nenhum prazo em aberto.</div>';

  // produtividade: prazos cumpridos por semana (8 semanas)
  const semanas = []; for (let k = 7; k >= 0; k--) semanas.push(semanaDe(somaDias(h, -7 * k)));
  const cont = semanas.map(s => est.prazos.filter(x => x.cumprido_em && semanaDe(x.cumprido_em) === s).length);
  const max = Math.max(1, ...cont);
  $('#prodBarras').innerHTML = semanas.map((s, i) => `<div class="pb" style="--i:${i}" tabindex="0" data-tip="Semana de ${br(s)}: ${plural(cont[i], 'prazo cumprido', 'prazos cumpridos')}">
    <span class="pb-fill" style="--h:${(cont[i] / max) * 100}%"></span><small>${br(s).slice(0, 5)}</small></div>`).join('');
  $('#prodTotal').textContent = cump30.length;
  $('#prodTaxa').textContent = cump30.length ? `${Math.round((noPrazo / cump30.length) * 100)}% dentro do prazo` : 'sem prazos cumpridos nos últimos 30 dias';
  buscaGeral(); desenhaQtd();
  requestAnimationFrame(() => $('#telaPainel').classList.add('animar'));
}
// clique (ou Enter) num item do Painel geral ou da Agenda abre o registro
function abreItem(el) {
  if (el.dataset.link) return window.open(el.dataset.link, '_blank', 'noopener');
  const [tipo, id] = el.dataset.abre.split(':'), n = Number(id);
  if (tipo === 'prazo') { const x = est.prazos.find(p => p.id === n); if (x) abrirPrazo(x); }
  if (tipo === 'tarefa') { const t = est.tarefas.find(p => p.id === n); if (t) abrirDetalheTar(t); }
  if (tipo === 'aud') { aba('audiencias'); requestAnimationFrame(() => { const a = document.querySelector(`[data-aud-id="${n}"]`); if (a) { a.scrollIntoView({ block: 'center' }); a.classList.add('destaque'); setTimeout(() => a.classList.remove('destaque'), 2500); } }); }
}
['#agendaGeral', '#agLista', '#prioridade'].forEach(sel => {
  $(sel).addEventListener('click', e => { if (e.target.closest('a')) return; const el = e.target.closest('[data-abre],[data-link]'); if (el) abreItem(el); });
  $(sel).addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const el = e.target.closest('[data-abre],[data-link]'); if (el) { e.preventDefault(); abreItem(el); } });
});
function contaAte(el, alvo) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !alvo) { el.textContent = alvo; return; }
  const t0 = performance.now(), dur = 700;
  const passo_ = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(alvo * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(passo_); };
  requestAnimationFrame(passo_);
}
$('#kpis').addEventListener('click', e => {
  const b = e.target.closest('[data-ir]'); if (!b) return;
  const [sec, filtro] = b.dataset.ir.split(':');
  if (sec === 'prazos' && filtro) { est.filtroP = filtro; desenhaPrazos(); }
  aba(sec);
});

// busca geral com filtros de tipo e período
const tiposBusca = { tudo: 'Tudo', clientes: 'Clientes', processos: 'Processos', prazos: 'Prazos', intimacoes: 'Intimações', audiencias: 'Audiências' };
est.tipoBusca = 'tudo';
// botões da busca que aparecem no Painel geral (escolha em Configurações > Aparência, lembrada neste aparelho)
est.tbOcultos = [];
try { est.tbOcultos = JSON.parse(localStorage.getItem('botoesBuscaOcultos') || '[]'); } catch {}
function desenhaCfgBotoes() {
  $('#cfgBotoes').innerHTML = Object.keys(tiposBusca).map(k => `<label><input type="checkbox" data-tbv="${k}"${est.tbOcultos.includes(k) ? '' : ' checked'}> ${tiposBusca[k]}</label>`).join('');
}
$('#cfgBotoes').addEventListener('change', e => {
  const k = e.target.dataset.tbv; if (!k) return;
  est.tbOcultos = e.target.checked ? est.tbOcultos.filter(x => x !== k) : [...new Set([...est.tbOcultos, k])];
  try { localStorage.setItem('botoesBuscaOcultos', JSON.stringify(est.tbOcultos)); } catch {}
  buscaGeral();
});
desenhaCfgBotoes();
function buscaGeral() {
  const q = $('#buscaGeral').value.trim(), per = Number($('#buscaPeriodo').value);
  if (est.tbOcultos.includes(est.tipoBusca)) est.tipoBusca = 'tudo';
  $('#filtrosBusca').innerHTML = Object.keys(tiposBusca).filter(k => !est.tbOcultos.includes(k)).map(k => `<button type="button" data-tb="${k}" aria-pressed="${est.tipoBusca === k}">${tiposBusca[k]}</button>`).join('');
  const caixa = $('#resultadosBusca');
  if (q.length < 2) { caixa.hidden = true; $('#geralCorpo').hidden = false; return; }
  const tem = t => est.tipoBusca === 'tudo' || est.tipoBusca === t;
  const ok = txt => sem(q).split(/\s+/).every(t => sem(txt).includes(t)) || (soDig(q).length >= 5 && soDig(txt).includes(soDig(q)));
  const noPeriodo = d => !per || !d || Math.abs(diasAte(d.slice(0, 10))) <= per;
  const r = [];
  if (tem('clientes')) est.clientes.filter(c => ok([c.nome, c.nome_completo, c.areas.join(' '), c.resumo].join(' '))).forEach(c => r.push(['Cliente', c.nome, c.areas.join(', ') || c.situacao, `clientes:${c.id}`]));
  if (tem('processos')) est.procs.filter(p => ok([p.numero, p.natureza, p.juizo, p.parte_contraria, p.contexto].join(' '))).forEach(p => { const c = est.clientes.find(x => x.id === p.cliente_id); r.push(['Processo', p.numero, [c?.nome, p.natureza, p.parte_contraria && 'x ' + p.parte_contraria].filter(Boolean).join(' · '), `clientes:${p.cliente_id}`]); });
  if (tem('prazos')) est.prazos.filter(x => noPeriodo(x.vencimento) && ok([x.ato, x.cliente, x.processo, x.juizo, x.observacao].join(' '))).forEach(x => r.push(['Prazo', `${x.ato} · ${br(x.vencimento)}`, [x.cliente, x.processo, x.cumprido_em ? 'cumprido' : ''].filter(Boolean).join(' · '), 'prazos']));
  if (tem('intimacoes')) est.intim.filter(x => noPeriodo(x.disponibilizacao) && ok([x.processo, x.orgao, x.partes, x.tipo, x.texto].join(' '))).slice(0, 30).forEach(x => r.push(['Intimação', `${x.tipo || 'Comunicação'} · ${br(x.disponibilizacao)}`, [x.processo, x.orgao].filter(Boolean).join(' · '), 'intimacoes']));
  if (tem('audiencias')) est.aud.filter(x => noPeriodo(x.quando) && ok([x.tipo, x.cliente, x.processo, x.juizo, x.observacao].join(' '))).forEach(x => r.push(['Audiência', `${x.tipo} · ${new Date(x.quando).toLocaleDateString('pt-BR')}`, [x.cliente, x.processo].filter(Boolean).join(' · '), 'audiencias']));
  caixa.hidden = false; $('#geralCorpo').hidden = true;
  caixa.innerHTML = r.length ? `<p class="sub">${plural(r.length, 'resultado', 'resultados')}</p><div class="lista">${r.slice(0, 80).map(([tipo, tit, sub, ir]) =>
    `<button type="button" class="res" data-res="${esc(ir)}"><span class="selo o">${esc(tipo)}</span><div><b>${esc(tit)}</b><small>${esc(sub)}</small></div></button>`).join('')}</div>`
    : '<div class="lista"><div class="vazio">Nada encontrado com esses filtros.</div></div>';
}
let bgT;
$('#buscaGeral').addEventListener('input', () => { clearTimeout(bgT); bgT = setTimeout(buscaGeral, 150); });
$('#buscaPeriodo').addEventListener('change', buscaGeral);
$('#filtrosBusca').addEventListener('click', e => { const b = e.target.closest('[data-tb]'); if (b) { est.tipoBusca = b.dataset.tb; buscaGeral(); } });
$('#resultadosBusca').addEventListener('click', e => {
  const b = e.target.closest('[data-res]'); if (!b) return;
  const [sec, id] = b.dataset.res.split(':');
  aba(sec);
  if (sec === 'clientes' && id) {
    const c = est.clientes.find(x => x.id === Number(id));
    est.buscaC = c.nome; $('#cliBusca').value = c.nome; desenhaClientes();
    const el = document.querySelector(`[data-cli="${id}"]`); if (el) { el.open = true; el.scrollIntoView({ block: 'start' }); }
  }
});

// ---------- tarefas (quadro a fazer / fazendo / feito) ----------
const colunas = [['a fazer', 'A fazer'], ['fazendo', 'Fazendo'], ['em revisão', 'Em revisão'], ['feito', 'Feito']];
est.filtroT = 'todas'; est.buscaT = '';
const nomeDe = id => { const p = (est.equipe || []).find(x => x.id === id) || est.perfis.find(x => x.id === id) || (est.perfil.id === id ? est.perfil : null); return p ? (p.nome || p.email) : ''; };
const pessoas = () => (est.equipe?.length ? est.equipe : [est.perfil]);
const filtrosT = {
  todas: () => true,
  minhas: t => t.responsavel === est.perfil.id,
  fila: t => !t.responsavel && t.situacao !== 'feito',
  acompanho: t => (t.participantes || []).includes(est.perfil.id),
  revisar: t => t.situacao === 'em revisão' && (t.revisor === est.perfil.id || (!t.revisor && est.perfil.papel === 'adm')),
  alta: t => t.prioridade === 'alta',
  atrasadas: t => t.situacao !== 'feito' && t.prazo && t.prazo < hojeISO(),
  semproc: t => !t.processo_id,
};
const nomesT = { todas: 'Todas', minhas: 'Minhas', fila: 'Fila (sem responsável)', acompanho: 'Acompanho', revisar: 'Para eu revisar', alta: 'Prioridade alta', atrasadas: 'Atrasadas', semproc: 'Sem processo' };
const ordemPri = { alta: 0, 'média': 1, baixa: 2 };

function desenhaTarefas() {
  const abertas = est.tarefas.filter(t => t.situacao !== 'feito').length;
  $('#bTar').hidden = !abertas; $('#bTar').textContent = abertas;
  $('#filtrosTar').innerHTML = Object.keys(filtrosT).map(k =>
    `<button type="button" data-ft="${k}" aria-pressed="${est.filtroT === k}">${nomesT[k]}<span class="n num">${est.tarefas.filter(t => t.situacao !== 'feito' && filtrosT[k](t)).length}</span></button>`).join('');
  const q = sem(est.buscaT);
  const lista = est.tarefas.filter(filtrosT[est.filtroT]).filter(t => {
    if (!q) return true;
    const c = est.clientes.find(x => x.id === t.cliente_id), p = est.procs.find(x => x.id === t.processo_id);
    return sem([t.titulo, t.descricao, c?.nome, p?.numero, p?.parte_contraria].join(' ')).includes(q);
  });
  $('#quadroTar').innerHTML = colunas.map(([sit, rot]) => {
    let xs = lista.filter(t => t.situacao === sit);
    xs = sit === 'feito' ? xs.sort((a, b) => (b.concluida_em || '').localeCompare(a.concluida_em || '')).slice(0, 20)
      : xs.sort((a, b) => ordemPri[a.prioridade] - ordemPri[b.prioridade] || (a.prazo || '9').localeCompare(b.prazo || '9'));
    return `<div class="col" data-col="${sit}"><div class="col-cab"><b>${rot}</b><span class="n num">${xs.length}</span></div>
      <div class="col-corpo">${xs.map(cartaoTar).join('') || '<div class="col-vazia">Arraste uma tarefa para cá</div>'}</div></div>`;
  }).join('');
}
function cartaoTar(t) {
  const c = est.clientes.find(x => x.id === t.cliente_id), p = est.procs.find(x => x.id === t.processo_id);
  const atras = t.situacao !== 'feito' && t.prazo && t.prazo < hojeISO();
  const idx = colunas.findIndex(([s]) => s === t.situacao);
  return `<article class="tar pri-${t.prioridade === 'média' ? 'media' : t.prioridade}" draggable="true" data-tar="${t.id}" tabindex="0" title="Clique para ver os detalhes">
    <b>${esc(t.titulo)}</b>
    ${c || p ? `<small>${esc([c?.nome, p?.numero, p?.parte_contraria && 'x ' + p.parte_contraria.split(';')[0]].filter(Boolean).join(' · '))}</small>` : ''}
    ${!t.processo_id && t.situacao !== 'feito' ? '<small class="tar-semproc">Sem processo: clique em editar e vincule</small>' : ''}
    <div class="tar-pe">
      <span class="selo ${t.prioridade === 'alta' ? 'v' : t.prioridade === 'média' ? 'h' : 'o'}">${esc(t.prioridade)}</span>
      ${t.prazo && t.prazo_original && t.situacao !== 'a fazer' ? `<span class="selo o" title="Agendada para ${br(t.prazo_original)}">${t.situacao === 'feito' ? br(t.prazo) : 'hoje'} · era ${br(t.prazo_original)}</span>`
        : t.prazo ? `<span class="selo ${atras ? 'v' : t.situacao !== 'feito' && t.prazo === hojeISO() ? 'h' : 'o'}">${atras ? 'atrasada · ' : t.situacao !== 'feito' && t.prazo === hojeISO() ? 'fatal · ' : ''}${br(t.prazo)}</span>` : ''}
      ${t.responsavel ? `<span class="av mini" title="${esc(nomeDe(t.responsavel))}">${esc(iniciais(nomeDe(t.responsavel)))}</span>` : ''}
      ${t.situacao === 'feito' && t.concluida_em ? `<span class="tar-conc" title="${esc(t.conclusao_comentario || '')}">Concluída em ${dataHora(t.concluida_em)}${t.concluida_por_nome ? ' por ' + esc(t.concluida_por_nome) : ''}${t.conclusao_comentario ? `<i>${esc(t.conclusao_comentario.length > 140 ? t.conclusao_comentario.slice(0, 140) + '...' : t.conclusao_comentario)}</i>` : ''}</span>` : ''}
      <span class="tar-mov"><button class="link" type="button" data-ed="1">editar</button></span>
    </div>
    <div class="tar-sit" role="group" aria-label="Situação da tarefa">${colunas.map(([s, r]) =>
      `<button type="button" data-mv="${s}" aria-pressed="${s === t.situacao}"${s === t.situacao ? ' disabled' : ''} title="${s === 'feito' ? 'Concluir (pede a data e o que foi feito)' : 'Mover para ' + r}">${r}</button>`).join('')}
    </div></article>`;
}
async function moverTar(id, situacao) {
  const t = est.tarefas.find(x => x.id === id); if (!t || t.situacao === situacao) return;
  if (situacao === 'feito') return abrirConcluir(t);
  // Fazendo traz a tarefa de outro dia para hoje; voltar para A fazer devolve à data agendada
  const h = hojeISO(), upd = { situacao, concluida_em: null };
  if (situacao === 'fazendo' && t.prazo && t.prazo !== h) { upd.prazo_original = t.prazo_original || t.prazo; upd.prazo = h; }
  if (situacao === 'a fazer' && t.prazo_original) { upd.prazo = t.prazo_original; upd.prazo_original = null; }
  Object.assign(t, upd); desenhaTarefas();
  const r = await sb.from('tarefas').update(upd).eq('id', id);
  if (!r.error && upd.prazo) avisoDesfazer(situacao === 'fazendo' ? `Trazida para hoje (estava em ${br(upd.prazo_original)}).` : `Voltou para ${br(upd.prazo)}, a data agendada.`);
  if (r.error) alertaTopo(traduz(r.error));
  await carregar();
}
$('#quadroTar').addEventListener('dragstart', e => { const a = e.target.closest('[data-tar]'); if (a) { e.dataTransfer.setData('text/plain', a.dataset.tar); a.classList.add('arrastando'); } });
$('#quadroTar').addEventListener('dragend', e => e.target.closest('[data-tar]')?.classList.remove('arrastando'));
$('#quadroTar').addEventListener('dragover', e => { const c = e.target.closest('[data-col]'); if (c) { e.preventDefault(); c.classList.add('alvo'); } });
$('#quadroTar').addEventListener('dragleave', e => e.target.closest('[data-col]')?.classList.remove('alvo'));
$('#quadroTar').addEventListener('drop', e => { const c = e.target.closest('[data-col]'); if (!c) return; e.preventDefault(); c.classList.remove('alvo'); moverTar(Number(e.dataTransfer.getData('text/plain')), c.dataset.col); });
$('#quadroTar').addEventListener('click', e => {
  const a = e.target.closest('[data-tar]'); if (!a) return;
  const id = Number(a.dataset.tar), b = e.target.closest('[data-mv],[data-ed]');
  if (b?.dataset.mv) return moverTar(id, b.dataset.mv);
  if (b?.dataset.ed) return abrirTar(est.tarefas.find(x => x.id === id));
  if (e.target.closest('button, a, [data-copia]')) return;
  abrirDetalheTar(est.tarefas.find(x => x.id === id));
});
$('#quadroTar').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.closest('button')) return;
  const a = e.target.closest('[data-tar]'); if (a) { e.preventDefault(); abrirDetalheTar(est.tarefas.find(x => x.id === Number(a.dataset.tar))); }
});

// ---------- tarefa: painel detalhado ----------
let tarDet = null;
function abrirDetalheTar(t) {
  if (!t) return; tarDet = t;
  const c = est.clientes.find(x => x.id === t.cliente_id), p = est.procs.find(x => x.id === t.processo_id), h = hojeISO();
  const rotSit = { 'a fazer': 'A fazer', fazendo: 'Fazendo', 'em revisão': 'Em revisão', feito: 'Feito' };
  $('#dtSit').textContent = rotSit[t.situacao] + ' · prioridade ' + t.prioridade;
  $('#dtSit').className = 'det-sit pri-' + (t.prioridade === 'média' ? 'media' : t.prioridade);
  $('#dtTit').textContent = t.titulo;
  const prazoTxt = t.prazo_original && t.situacao !== 'a fazer' ? `${br(t.prazo)} (trazida para o dia; agendada para ${br(t.prazo_original)})`
    : t.prazo ? br(t.prazo) + (t.situacao !== 'feito' ? (t.prazo < h ? ' · atrasada' : t.prazo === h ? ' · fatal' : '') : '') : 'sem data';
  const linhas = [
    ['Cliente', c ? esc(c.nome) : '—'],
    ['Processo', p ? `<span class="num">${esc(p.numero)}</span>${p.natureza ? ' · ' + esc(p.natureza) : ''}${p.juizo ? '<br><small>' + esc(p.juizo) + '</small>' : ''}` : '—'],
    ['Responsável', t.responsavel ? esc(nomeDe(t.responsavel) || 'membro da equipe') : 'ninguém (fila)'],
    ['Revisor', t.revisor ? esc(nomeDe(t.revisor)) : 'titular'],
    ['Acompanham', (t.participantes || []).map(nomeDe).filter(Boolean).map(esc).join(', ') || 'ninguém'],
    ['Fazer até', esc(prazoTxt)],
    ['Criada em', `${t.criado_em ? dataHora(t.criado_em) : '—'}${t.criado_por && nomeDe(t.criado_por) ? ' por ' + esc(nomeDe(t.criado_por)) : ''}`],
  ];
  $('#dtGrade').innerHTML = linhas.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('#dtDesc').innerHTML = t.descricao ? `<b class="hist-t">Detalhes</b><p>${esc(t.descricao)}</p>` : '';
  $('#dtDesc').hidden = !t.descricao;
  $('#dtConc').hidden = t.situacao !== 'feito';
  $('#dtConc').innerHTML = t.situacao === 'feito' ? `<b class="hist-t">Conclusão</b><p><b>${t.concluida_em ? dataHora(t.concluida_em) : 'data não registrada'}</b>${t.concluida_por_nome ? ' por ' + esc(t.concluida_por_nome) : ''}</p>${t.conclusao_comentario ? `<p>${esc(t.conclusao_comentario)}</p>` : '<p class="nota-in">Sem registro do que foi feito.</p>'}` : '';
  mostraHist('#dtHist', { processo: p?.numero, cliente: c?.nome }, { tipo: 'tarefa', id: t.id });
  desenhaRevisao(t); carregarComs(t);
  $('#dtMov').innerHTML = colunas.map(([s, r]) => `<button type="button" data-dmv="${s}" aria-pressed="${s === t.situacao}"${s === t.situacao ? ' disabled' : ''}>${r}</button>`).join('');
  if (!$('#dTarDet').open) $('#dTarDet').showModal();
}
$('#dtMov').addEventListener('click', async e => {
  const b = e.target.closest('[data-dmv]'); if (!b || !tarDet) return;
  const t = tarDet; $('#dTarDet').close();
  await moverTar(t.id, b.dataset.dmv);
});
$('#dtEditar').addEventListener('click', () => { const t = tarDet; $('#dTarDet').close(); abrirTar(t); });
$('#filtrosTar').addEventListener('click', e => { const b = e.target.closest('[data-ft]'); if (b) { est.filtroT = b.dataset.ft; desenhaTarefas(); } });
$('#tarBusca').addEventListener('input', e => { est.buscaT = e.target.value; desenhaTarefas(); });

function opcoesClientes(sel) { return '<option value="">Sem cliente</option>' + est.clientes.map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${esc(c.nome)}</option>`).join(''); }
function opcoesProcs(cid, sel, vazio = 'Sem processo') { return `<option value="">${cid ? vazio : 'Escolha o cliente primeiro'}</option>` + est.procs.filter(p => p.cliente_id === cid).map(p => `<option value="${p.id}"${p.id === sel ? ' selected' : ''}>${esc(p.numero)}${p.parte_contraria ? ' · x ' + esc(p.parte_contraria.split(';')[0].slice(0, 40)) : p.natureza ? ' · ' + esc(p.natureza.slice(0, 40)) : ''}</option>`).join(''); }
// tarefa (07/12/2026): todo item de cliente fica ligado a um processo; ao escolher, mostra os dados dele
function procsTar(cid, sel) {
  const ps = est.procs.filter(p => p.cliente_id === cid);
  $('#tProc').innerHTML = opcoesProcs(cid, sel ?? (ps.length === 1 ? ps[0].id : null), 'Escolha o processo');
  infoProcTar();
}
function infoProcTar() {
  const p = est.procs.find(x => x.id === Number($('#tProc').value)), el = $('#tProcInfo');
  el.hidden = !p; if (!p) return;
  el.innerHTML = [p.parte_contraria && `<b>Parte contrária:</b> ${esc(p.parte_contraria)}`, p.natureza && `<b>Classe:</b> ${esc(p.natureza)}`,
    p.juizo && `<b>Juízo:</b> ${esc(p.juizo)}`, p.etapa && `<b>Etapa:</b> ${esc(p.etapa)}`, p.situacao && p.situacao !== 'Em andamento' && `<b>Situação:</b> ${esc(p.situacao)}`]
    .filter(Boolean).join(' · ') || 'Processo sem dados. Abra o processo em Clientes e use Buscar dados.';
}
let tarEd = null, tarIntim = null;
function abrirTar(t = null, base = {}) {
  tarEd = t; tarIntim = t ? null : (base.intimacao_id || null); const f = $('#fTar'); f.reset(); erro(f, '');
  const v = t || base;
  $('#dTarTit').textContent = t ? 'Editar tarefa' : 'Nova tarefa';
  $('#tCli').innerHTML = opcoesClientes(v.cliente_id || null);
  procsTar(v.cliente_id || null, v.processo_id || (t ? null : undefined));
  $('#tResp').innerHTML = '<option value="">Ninguém</option>' + pessoas().map(p => `<option value="${p.id}"${p.id === (t ? t.responsavel : est.perfil.id) ? ' selected' : ''}>${esc(p.nome || p.email)}</option>`).join('');
  $('#tRev').innerHTML = '<option value="">Titular (padrão)</option>' + pessoas().map(p => `<option value="${p.id}"${p.id === v.revisor ? ' selected' : ''}>${esc(p.nome || p.email)}</option>`).join('');
  $('#tPart').innerHTML = pessoas().map(p => `<label><input type="checkbox" value="${p.id}"${(v.participantes || []).includes(p.id) ? ' checked' : ''}> ${esc(p.nome || p.email)}</label>`).join('');
  $('#tTitulo').value = v.titulo || ''; $('#tDesc').value = v.descricao || ''; $('#tPrazo').value = v.prazo || '';
  $('#tPri').value = v.prioridade || 'média'; $('#tSit').value = v.situacao || 'a fazer';
  $('#tConcEm').value = localDT(v.concluida_em || new Date()); $('#tConcEm').max = localDT(new Date());
  $('#tConcCom').value = v.conclusao_comentario || '';
  $('#tConcPor').textContent = v.concluida_por_nome || (v.situacao === 'feito' ? '' : 'você, ao salvar');
  $('#tConcBloco').hidden = $('#tSit').value !== 'feito';
  histTar();
  $('#tApagar').hidden = !t || !(est.perfil.papel === 'adm' || t.criado_por === est.perfil.id);
  $('#dTar').showModal();
}
$('#tCli').addEventListener('change', e => procsTar(Number(e.target.value) || null));
$('#tProc').addEventListener('change', infoProcTar);
function histTar() {
  const c = est.clientes.find(x => x.id === Number($('#tCli').value)), p = est.procs.find(x => x.id === Number($('#tProc').value));
  mostraHist('#tHist', { processo: p?.numero, cliente: c?.nome }, tarEd ? { tipo: 'tarefa', id: tarEd.id } : {});
}
$('#tCli').addEventListener('change', histTar); $('#tProc').addEventListener('change', histTar);
$('#tSit').addEventListener('change', e => { $('#tConcBloco').hidden = e.target.value !== 'feito'; if (e.target.value === 'feito' && tarEd?.situacao !== 'feito') $('#tConcEm').value = localDT(new Date()); });
$('#novaTar').addEventListener('click', () => abrirTar());
$('#fTar').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const situacao = $('#tSit').value;
    if ($('#tCli').value && !$('#tProc').value) return erro(f, 'Vincule a tarefa a um processo do cliente. Se o caso ainda não foi ajuizado, clique em Cadastrar e use o número "A distribuir" com a etapa "Inicial em preparo".');
    const reg = { titulo: $('#tTitulo').value.trim(), descricao: $('#tDesc').value.trim() || null, cliente_id: Number($('#tCli').value) || null,
      processo_id: Number($('#tProc').value) || null, responsavel: $('#tResp').value || null, prazo: $('#tPrazo').value || null,
      ...(tarEd && ($('#tPrazo').value || null) !== tarEd.prazo ? { prazo_original: null } : {}),
      prioridade: $('#tPri').value, situacao, revisor: $('#tRev').value || null,
      participantes: $$('#tPart input:checked').map(i => i.value),
      concluida_em: situacao === 'feito' ? new Date($('#tConcEm').value || Date.now()).toISOString() : null,
      conclusao_comentario: situacao === 'feito' ? ($('#tConcCom').value.trim() || null) : null };
    const concluiuAgora = situacao === 'feito' && tarEd?.situacao !== 'feito';
    if (!tarEd && tarIntim) { reg.intimacao_id = tarIntim; await sb.from('intimacoes').update({ assumido_por: reg.responsavel }).eq('id', tarIntim); }
    const r = tarEd ? await sb.from('tarefas').update(reg).eq('id', tarEd.id) : await sb.from('tarefas').insert(reg);
    if (r.error) return erro(f, r.error);
    $('#dTar').close(); await carregar();
    if (concluiuAgora) avisoDesfazer('Tarefa concluída. Quem acompanha a tarefa foi notificado.');
  });
});

// ---------- concluir tarefa: data, comentário e notificação ----------
let concAlvo = null;   // { tipo: 'tarefa' | 'prazo', item }
function abrirConcluir(item, tipo = 'tarefa') {
  concAlvo = { tipo, item }; const f = $('#fConcluir'); f.reset(); erro(f, '');
  const prazo = tipo === 'prazo';
  $('#cTit').textContent = prazo ? 'Prazo cumprido' : 'Concluir tarefa';
  $('#cEmRot').textContent = prazo ? 'Cumprido em' : 'Concluída em';
  $('#cTarNome').textContent = prazo ? `${item.ato} · ${item.cliente}${item.processo ? ' · ' + item.processo : ''}` : item.titulo;
  $('#cNota').textContent = prazo ? 'Quem lançou o prazo e o administrador recebem uma notificação.' : 'Quem criou a tarefa, o responsável e o administrador recebem uma notificação.';
  $('#cEm').value = localDT(new Date()); $('#cEm').max = localDT(new Date());
  mostraHist('#cHist', ctxDe(item, tipo), { tipo, id: item.id });
  $('#cProx').checked = false; $('#cProxCampos').hidden = true; $('#cProxTit').required = false;
  $('#cProxResp').innerHTML = '<option value="">Ninguém</option>' + pessoas().map(p => `<option value="${p.id}"${p.id === ((!prazo && item.responsavel) || est.perfil.id) ? ' selected' : ''}>${esc(p.nome || p.email)}</option>`).join('');
  $('#dConcluir').showModal(); $('#cCom').focus();
}
$('#cProx').addEventListener('change', () => { const on = $('#cProx').checked; $('#cProxCampos').hidden = !on; $('#cProxTit').required = on; if (on) $('#cProxTit').focus(); });
$('#fConcluir').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const quando = new Date($('#cEm').value);
    if (isNaN(quando)) return erro(f, 'Informe a data da conclusão.');
    if (quando.getTime() > Date.now() + 60000) return erro(f, 'A data da conclusão não pode ser no futuro.');
    const com = $('#cCom').value.trim() || null, prazo = concAlvo.tipo === 'prazo';
    const prox = $('#cProx').checked;
    if (prox && !$('#cProxTit').value.trim()) return erro(f, 'Escreva a próxima tarefa ou desmarque a opção.');
    const r = prazo
      ? await sb.from('prazos').update({ cumprido_em: quando.toISOString(), cumprimento_comentario: com }).eq('id', concAlvo.item.id)
      : await sb.from('tarefas').update({ situacao: 'feito', concluida_em: quando.toISOString(), conclusao_comentario: com }).eq('id', concAlvo.item.id);
    if (r.error) return erro(f, r.error);
    let novaOk = false;
    if (prox) {
      const it = concAlvo.item, ctx = ctxDe(it, concAlvo.tipo);
      let cliente_id = prazo ? null : it.cliente_id, processo_id = prazo ? null : it.processo_id;
      if (prazo) {
        const p = it.processo && soDig(it.processo).length >= 7 ? est.procs.find(x => soDig(x.numero) === soDig(it.processo)) : null;
        processo_id = p?.id || null;
        cliente_id = p?.cliente_id || est.clientes.find(c => sem(c.nome).trim() === sem(it.cliente).trim())?.id || null;
      }
      const origem = prazo ? `prazo "${it.ato}"` : `tarefa "${it.titulo}"`;
      const desc = [`Depois de: ${origem}, concluído em ${dataHora(quando.toISOString())}.`, com ? `O que foi feito: ${com}` : '',
        !cliente_id && ctx.cliente ? `Cliente: ${ctx.cliente}` : '', !processo_id && ctx.processo ? `Processo: ${ctx.processo}` : ''].filter(Boolean).join('\n');
      const n = await sb.from('tarefas').insert({ titulo: $('#cProxTit').value.trim(), descricao: desc, cliente_id, processo_id,
        responsavel: $('#cProxResp').value || null, prazo: $('#cProxPrazo').value || null, prioridade: $('#cProxPri').value, situacao: 'a fazer' });
      if (n.error) { $('#dConcluir').close(); await carregar(); return avisoDesfazer('Concluído, mas a próxima tarefa não foi criada: ' + (n.error.message || n.error)); }
      novaOk = true;
    }
    $('#dConcluir').close(); await carregar();
    avisoDesfazer((prazo ? 'Prazo cumprido e registrado. O administrador foi notificado.' : 'Tarefa concluída. Quem acompanha a tarefa foi notificado.') + (novaOk ? ' Próxima tarefa criada em A fazer.' : ''));
  });
});

// ---------- histórico do processo: o que já foi feito (contexto para a próxima tarefa) ----------
function ctxDe(item, tipo) {
  if (tipo === 'prazo') return { processo: item.processo, cliente: item.cliente };
  const c = est.clientes.find(x => x.id === item.cliente_id), p = est.procs.find(x => x.id === item.processo_id);
  return { processo: p?.numero, cliente: c?.nome };
}
function historico({ processo, cliente }, exceto = {}) {
  const num = soDig(processo), cli = sem(cliente).trim();
  if (num.length < 7 && cli.length < 4) return [];
  const casa = (proc, nome) => (num.length >= 7 && soDig(proc).includes(num)) || (num.length < 7 && cli.length >= 4 && sem(nome).trim() === cli);
  const xs = [];
  est.prazos.filter(x => x.cumprido_em && !(exceto.tipo === 'prazo' && exceto.id === x.id) && casa(x.processo, x.cliente))
    .forEach(x => xs.push({ quando: x.cumprido_em, tipo: 'Prazo', titulo: x.ato, quem: x.cumprido_por_nome, obs: x.cumprimento_comentario }));
  est.tarefas.filter(t => t.situacao === 'feito' && t.concluida_em && !(exceto.tipo === 'tarefa' && exceto.id === t.id)).forEach(t => {
    const c = est.clientes.find(k => k.id === t.cliente_id), p = est.procs.find(k => k.id === t.processo_id);
    if (casa(p?.numero, c?.nome)) xs.push({ quando: t.concluida_em, tipo: 'Tarefa', titulo: t.titulo, quem: t.concluida_por_nome, obs: t.conclusao_comentario });
  });
  return xs.sort((a, b) => b.quando.localeCompare(a.quando)).slice(0, 5);
}
function mostraHist(sel, ctx, exceto) {
  const xs = historico(ctx, exceto), el = $(sel);
  el.hidden = !xs.length;
  el.innerHTML = xs.length ? `<b class="hist-t">Já feito neste ${soDig(ctx.processo).length >= 7 ? 'processo' : 'cliente'}</b>` + xs.map(x =>
    `<div class="hist-i"><span class="num">${dataHora(x.quando)}</span> · ${x.tipo}: ${esc(x.titulo)}${x.quem ? ` <small>(${esc(x.quem)})</small>` : ''}${x.obs ? `<p>${esc(x.obs)}</p>` : ''}</div>`).join('') : '';
}

// ---------- notificações ----------
est.notif = [];
async function carregarNotif() {
  const { data, error } = await sb.from('notificacoes').select('*').order('criado_em', { ascending: false }).limit(50);
  if (error) return console.error(error);
  const antes = new Set(est.notif.map(n => n.id)), primeira = !est.notifCarregou;
  est.notif = data || []; est.notifCarregou = true;
  const naoLidas = est.notif.filter(n => !n.lida_em).length;
  for (const b of [$('#bNotif'), $('#bNotifMov')]) { b.hidden = !naoLidas; b.textContent = naoLidas; }
  const novas = est.notif.filter(n => !n.lida_em && !antes.has(n.id));
  if (novas.length && (primeira || antes.size >= 0)) avisoDesfazer(novas.length === 1 ? novas[0].titulo : `Você tem ${novas.length} notificações novas.`);
  if ($('#dNotif').open) desenhaNotif();
}
function desenhaNotif() {
  $('#listaNotif').innerHTML = est.notif.length ? est.notif.map(n => `<div class="notif ${n.lida_em ? '' : 'nova'}">
      <b>${esc(n.titulo)}</b>${n.texto ? `<p>${esc(n.texto)}</p>` : ''}<small>${dataHora(n.criado_em)}</small></div>`).join('')
    : '<div class="vazio">Nenhuma notificação.</div>';
  $('#notifLidas').hidden = !est.notif.some(n => !n.lida_em);
}
async function marcarLidas() {
  const ids = est.notif.filter(n => !n.lida_em).map(n => n.id); if (!ids.length) return;
  const agora = new Date().toISOString();
  const r = await sb.from('notificacoes').update({ lida_em: agora }).in('id', ids);
  if (r.error) return alertaTopo(traduz(r.error));
  est.notif.forEach(n => { if (!n.lida_em) n.lida_em = agora; });
  for (const b of [$('#bNotif'), $('#bNotifMov')]) b.hidden = true;
}
$('#notifLidas').addEventListener('click', async () => { await marcarLidas(); desenhaNotif(); });
$('#dNotif').addEventListener('close', marcarLidas);
document.addEventListener('click', e => { if (e.target.closest('[data-acao="notif"]')) { desenhaNotif(); $('#dNotif').showModal(); } });
setInterval(() => { if (!$('#telaPainel').hidden) carregarNotif(); }, 120000);

$('#tApagar').addEventListener('click', async e => {
  if (!(await confirmaDuplo(e.currentTarget, 'Apagar esta tarefa?'))) return;
  const r = await paraLixeira('tarefas', tarEd.id); if (r.error) return erro($('#fTar'), r.error);
  $('#dTar').close(); await carregar();
});

// ---------- financeiro (só o administrador; o banco também barra os demais) ----------
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const mesDe = d => d.slice(0, 7);
const rotMes = m => new Date(m + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '');
const somaMes = (m, n) => { const d = new Date(m + '-15T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 7); };
est.finPer = 'mes'; est.finTipo = 'todos'; est.finSit = 'todos'; est.finBusca = '';
const periodosF = { mes: 'Este mês', prox: 'Próximo mês', tri: 'Últimos 3 meses', ano: 'Este ano', tudo: 'Tudo' };
const noPer = l => {
  const m = mesDe(l.vencimento), agora = mesDe(hojeISO());
  return est.finPer === 'mes' ? m === agora : est.finPer === 'prox' ? m === somaMes(agora, 1)
    : est.finPer === 'tri' ? m >= somaMes(agora, -2) && m <= agora : est.finPer === 'ano' ? m.slice(0, 4) === agora.slice(0, 4) : true;
};
const sitL = l => (l.pago_em ? 'pago' : l.vencimento < hojeISO() ? 'vencido' : 'em aberto');

function desenhaFinanceiro() {
  if (!podeFin()) return;
  const L = est.lanc, agora = mesDe(hojeISO());
  const doMes = L.filter(l => l.pago_em && mesDe(l.pago_em) === agora);
  const receb = doMes.filter(l => l.tipo === 'receita').reduce((s, l) => s + Number(l.valor), 0);
  const desp = doMes.filter(l => l.tipo === 'despesa').reduce((s, l) => s + Number(l.valor), 0);
  const aReceber = L.filter(l => l.tipo === 'receita' && !l.pago_em);
  const vencidas = aReceber.filter(l => l.vencimento < hojeISO());
  const mesAberto = aReceber.filter(l => mesDe(l.vencimento) === agora);
  const k = [
    [brl(receb), 'recebido neste mês', ''],
    [brl(desp), 'despesas pagas neste mês', ''],
    [brl(receb - desp), 'resultado do mês', receb - desp < 0 ? 'v' : ''],
    [brl(mesAberto.reduce((s, l) => s + Number(l.valor), 0)), `a receber neste mês · ${plural(mesAberto.length, 'lançamento', 'lançamentos')}`, ''],
    [brl(vencidas.reduce((s, l) => s + Number(l.valor), 0)), `em atraso · ${plural(vencidas.length, 'lançamento', 'lançamentos')}`, vencidas.length ? 'v' : ''],
  ];
  $('#finKpis').innerHTML = k.map(([v, t, c], i) => `<div class="kpi ${c}" style="--i:${i}"><b class="num">${v}</b><span>${esc(t)}</span></div>`).join('');

  // gráfico: recebido x despesas pagas, 6 meses (duas séries, legenda + rótulo no hover)
  const meses = Array.from({ length: 6 }, (_, i) => somaMes(agora, i - 5));
  const serie = tipo => meses.map(m => L.filter(l => l.tipo === tipo && l.pago_em && mesDe(l.pago_em) === m).reduce((s, l) => s + Number(l.valor), 0));
  const rec = serie('receita'), des = serie('despesa'), max = Math.max(1, ...rec, ...des);
  $('#finGraf').innerHTML = meses.map((m, i) => `<div class="fg" style="--i:${i}">
      <div class="fg-par"><span class="fg-b rec" style="--h:${(rec[i] / max) * 100}%" tabindex="0" data-tip="${rotMes(m)} · recebido ${brl(rec[i])}"></span>
      <span class="fg-b des" style="--h:${(des[i] / max) * 100}%" tabindex="0" data-tip="${rotMes(m)} · despesas ${brl(des[i])}"></span></div>
      <small>${rotMes(m)}</small></div>`).join('');
  $('#finTabela').innerHTML = `<table><thead><tr><th>Mês</th><th>Recebido</th><th>Despesas</th><th>Resultado</th></tr></thead><tbody>${meses.map((m, i) =>
    `<tr><td>${rotMes(m)}</td><td class="num">${brl(rec[i])}</td><td class="num">${brl(des[i])}</td><td class="num">${brl(rec[i] - des[i])}</td></tr>`).join('')}</tbody></table>`;

  // filtros e lista
  const chips = (obj, atual, attr) => Object.entries(obj).map(([k2, v]) => `<button type="button" ${attr}="${k2}" aria-pressed="${atual === k2}">${v}</button>`).join('');
  $('#finFiltros').innerHTML = chips(periodosF, est.finPer, 'data-fp2') + '<span class="sep"></span>' +
    chips({ todos: 'Receitas e despesas', receita: 'Receitas', despesa: 'Despesas' }, est.finTipo, 'data-ftp') + '<span class="sep"></span>' +
    chips({ todos: 'Qualquer situação', 'em aberto': 'Em aberto', vencido: 'Em atraso', pago: 'Pagos' }, est.finSit, 'data-fs');
  const q = sem(est.finBusca);
  const lista = L.filter(l => (est.finSit === 'vencido' ? true : noPer(l)) && (est.finTipo === 'todos' || l.tipo === est.finTipo) && (est.finSit === 'todos' || sitL(l) === est.finSit))
    .filter(l => { if (!q) return true; const c = est.clientes.find(x => x.id === l.cliente_id); return sem([l.categoria, l.descricao, c?.nome, l.forma, l.observacao].join(' ')).includes(q); })
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const tot = t => lista.filter(l => l.tipo === t).reduce((s, l) => s + Number(l.valor), 0);
  $('#finResumo').textContent = `${plural(lista.length, 'lançamento', 'lançamentos')} · receitas ${brl(tot('receita'))} · despesas ${brl(tot('despesa'))}`;
  $('#finLista').innerHTML = lista.length ? lista.map(l => {
    const c = est.clientes.find(x => x.id === l.cliente_id), s = sitL(l);
    return `<div class="item ${l.pago_em ? 'feito' : ''}">
      <div class="data num">${br(l.vencimento)}<small>${esc(l.parcela ? 'parcela ' + l.parcela : l.forma || '')}</small></div>
      <div><b>${esc(l.categoria)}${l.descricao ? ' · ' + esc(l.descricao) : ''}</b><div class="meta">${c ? `<span>${esc(c.nome)}</span>` : ''}<span class="selo ${s === 'pago' ? 'f' : s === 'vencido' ? 'v' : 'o'}">${s === 'pago' ? 'pago em ' + br(l.pago_em) : s}</span></div></div>
      <div class="acoes"><b class="valor ${l.tipo} num">${l.tipo === 'despesa' ? '−' : '+'} ${brl(l.valor)}</b>
        ${l.pago_em ? `<button class="btn sec peq" data-fl="desfazer" data-id="${l.id}">Desfazer</button>` : `<button class="btn ok peq" data-fl="pagar" data-id="${l.id}">${l.tipo === 'receita' ? 'Recebido' : 'Pago'}</button>`}
        <button class="btn sec peq" data-fl="editar" data-id="${l.id}">Editar</button>
        <button class="btn nao peq" data-fl="apagar" data-id="${l.id}">Apagar</button></div>
    </div>`;
  }).join('') : '<div class="vazio">Nenhum lançamento com esses filtros.</div>';
}
$('#finFiltros').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fp2) est.finPer = b.dataset.fp2; if (b.dataset.ftp) est.finTipo = b.dataset.ftp; if (b.dataset.fs) est.finSit = b.dataset.fs;
  desenhaFinanceiro();
});
$('#finBusca').addEventListener('input', e => { est.finBusca = e.target.value; desenhaFinanceiro(); });
$('#finVerTabela').addEventListener('click', e => { const t = $('#finTabela'); t.hidden = !t.hidden; e.currentTarget.textContent = t.hidden ? 'Ver em tabela' : 'Ocultar tabela'; });
$('#finLista').addEventListener('click', async e => {
  const b = e.target.closest('[data-fl]'); if (!b) return;
  const id = Number(b.dataset.id), l = est.lanc.find(x => x.id === id);
  if (b.dataset.fl === 'editar') return abrirLanc(l);
  if (b.dataset.fl === 'apagar' && !(await confirmaDuplo(b, 'Apagar este lançamento?'))) return;
  await ocupado(b, async () => {
    const r = b.dataset.fl === 'apagar' ? await paraLixeira('lancamentos', id)
      : await sb.from('lancamentos').update({ pago_em: b.dataset.fl === 'pagar' ? hojeISO() : null }).eq('id', id);
    if (r.error) alertaTopo(traduz(r.error));
    await carregar();
  });
});

let lancEd = null;
function abrirLanc(l = null, base = {}) {
  lancEd = l; const f = $('#fLanc'); f.reset(); erro(f, '');
  const v = l || base;
  $('#dLancTit').textContent = l ? 'Editar lançamento' : 'Novo lançamento';
  $('#lTipo').value = v.tipo || 'receita'; $('#lCat').value = v.categoria || '';
  $('#lDesc').value = v.descricao || ''; $('#lValor').value = v.valor || ''; $('#lVenc').value = v.vencimento || hojeISO();
  $('#lCli').innerHTML = opcoesClientes(v.cliente_id || null); $('#lProc').innerHTML = opcoesProcs(v.cliente_id || null, v.processo_id || null);
  $('#lForma').value = v.forma || ''; $('#lObs').value = v.observacao || '';
  $('#lPago').checked = !!v.pago_em; $('#lPagoEm').value = v.pago_em || hojeISO();
  $('#lParc').value = 1; $('#lParcBox').hidden = !!l;
  $('#dLanc').showModal();
}
$('#lCli').addEventListener('change', e => ($('#lProc').innerHTML = opcoesProcs(Number(e.target.value) || null, null)));
$('#novoLanc').addEventListener('click', () => abrirLanc());
$('#fLanc').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const valor = Number(String($('#lValor').value).replace(/\./g, '').replace(',', '.'));
    if (!(valor > 0)) return erro(f, 'Informe um valor maior que zero.');
    const reg = { tipo: $('#lTipo').value, categoria: $('#lCat').value.trim(), descricao: $('#lDesc').value.trim() || null,
      cliente_id: Number($('#lCli').value) || null, processo_id: Number($('#lProc').value) || null, forma: $('#lForma').value.trim() || null,
      observacao: $('#lObs').value.trim() || null, pago_em: $('#lPago').checked ? $('#lPagoEm').value : null };
    let r;
    if (lancEd) r = await sb.from('lancamentos').update({ ...reg, valor, vencimento: $('#lVenc').value }).eq('id', lancEd.id);
    else {
      const n = Math.max(1, Math.min(60, Number($('#lParc').value) || 1)), venc0 = $('#lVenc').value;
      const cada = Math.floor((valor / n) * 100) / 100, resto = Math.round((valor - cada * n) * 100) / 100;
      const linhas = Array.from({ length: n }, (_, i) => {
        const d = new Date(venc0 + 'T12:00:00'); d.setMonth(d.getMonth() + i);
        return { ...reg, valor: i === 0 ? cada + resto : cada, vencimento: d.toISOString().slice(0, 10), parcela: n > 1 ? `${i + 1}/${n}` : null, pago_em: i === 0 ? reg.pago_em : null };
      });
      r = await sb.from('lancamentos').insert(linhas);
    }
    if (r.error) return erro(f, r.error);
    $('#dLanc').close(); await carregar();
  });
});

// ---------- Google Agenda (leitura e gravação pela conta Google do usuário) ----------
// O acesso fica só neste navegador, enquanto a sessão durar; o painel não guarda a senha do Google.
const G = { token: null, expira: 0, cliente: null };
try { const g = JSON.parse(sessionStorage.getItem('gcal') || 'null'); if (g && g.expira > Date.now()) Object.assign(G, g); } catch {}
const gLigado = () => G.token && G.expira > Date.now();
function carregaGis() {
  return new Promise((ok, falha) => {
    if (window.google?.accounts?.oauth2) return ok();
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = ok; s.onerror = () => falha(new Error('Não foi possível carregar o login do Google.')); document.head.appendChild(s);
  });
}
async function conectarGoogle(silencioso = false) {
  await carregaGis();
  return new Promise((ok, falha) => {
    G.cliente = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: 'https://www.googleapis.com/auth/calendar.events',
      prompt: silencioso ? '' : 'consent', hint: est.perfil?.email,
      callback: r => {
        if (r.error) return falha(new Error(r.error_description || r.error));
        G.token = r.access_token; G.expira = Date.now() + (Number(r.expires_in) - 60) * 1000;
        try { sessionStorage.setItem('gcal', JSON.stringify({ token: G.token, expira: G.expira })); } catch {}
        ok();
      },
      error_callback: e => falha(new Error(e?.type === 'popup_closed' ? 'Janela do Google fechada.' : 'O Google não autorizou.')),
    });
    G.cliente.requestAccessToken();
  });
}
function desligarGoogle() {
  if (G.token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(G.token, () => {});
  G.token = null; G.expira = 0; est.google = null; sessionStorage.removeItem('gcal');
  desenhaAgenda(); desenhaGeral();
}
async function gApi(rota, opt = {}) {
  if (!gLigado()) throw new Error('Google Agenda desconectado.');
  const r = await fetch('https://www.googleapis.com/calendar/v3/' + rota, { ...opt, headers: { Authorization: 'Bearer ' + G.token, 'Content-Type': 'application/json', ...(opt.headers || {}) } });
  if (r.status === 401) { G.token = null; sessionStorage.removeItem('gcal'); throw new Error('A conexão com o Google expirou. Conecte de novo.'); }
  if (!r.ok) throw new Error('Google Agenda respondeu ' + r.status + '.');
  return r.status === 204 ? null : r.json();
}
async function lerGoogle() {
  if (!gLigado()) { est.google = null; return; }
  const ini = new Date(); ini.setDate(ini.getDate() - 1);
  const fim = new Date(); fim.setDate(fim.getDate() + 90);
  const q = new URLSearchParams({ timeMin: ini.toISOString(), timeMax: fim.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
  try {
    const j = await gApi('calendars/primary/events?' + q);
    est.google = (j.items || []).filter(e => e.status !== 'cancelled').map(e => {
      const dt = e.start?.dateTime, dia = (dt || e.start?.date || '').slice(0, 10);
      const ehAud = /audi[eê]ncia|⚖/i.test(e.summary || '');
      return { dia, hora: dt ? new Date(dt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '', tipo: ehAud ? 'audiência' : 'agenda',
        titulo: e.summary || '(sem título)', sub: e.location || '', link: e.htmlLink, texto: [e.summary, e.description, e.location].join(' ') };
    });
  } catch (err) { est.google = null; $('#agMsg').hidden = false; $('#agMsg').textContent = traduz(err); }
}
function eventosDoCliente(c) {
  if (!est.google) return [];
  const nums = procsDe(c).map(p => soDig(p.numero)).filter(n => n.length >= 15);
  const nomes = [c.nome, c.nome_completo].filter(n => n && n.length > 3).map(sem);
  return est.google.filter(e => e.dia >= hojeISO() && (nums.some(n => soDig(e.texto).includes(n)) || nomes.some(n => sem(e.texto).includes(n))));
}
async function gravarNoGoogle(ev) {
  if (!gLigado()) return false;
  await gApi('calendars/primary/events', { method: 'POST', body: JSON.stringify(ev) });
  return true;
}
const eventoPrazo = x => ({
  summary: `PRAZO: ${x.ato} - ${x.cliente}`,
  description: [x.processo && 'Processo nº ' + x.processo, x.juizo, x.observacao, 'Lançado pelo painel.'].filter(Boolean).join('\n'),
  start: { date: x.vencimento }, end: { date: somaDias(x.vencimento, 1) },
  reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 3 * 1440 }, { method: 'popup', minutes: 1440 }] },
});
const eventoAud = x => {
  const ini = new Date(x.quando), fim = new Date(ini.getTime() + 60 * 60000);
  return {
    summary: `AUDIÊNCIA - ${x.tipo} - ${x.cliente}`, location: x.formato === 'presencial' ? (x.juizo || '') : (x.link || 'Sala virtual'),
    description: [x.processo && 'Processo nº ' + x.processo, x.juizo, x.formato && 'Formato: ' + x.formato, x.link && 'Sala: ' + x.link, x.observacao, 'Lançada pelo painel.'].filter(Boolean).join('\n'),
    start: { dateTime: ini.toISOString(), timeZone: 'America/Bahia' }, end: { dateTime: fim.toISOString(), timeZone: 'America/Bahia' },
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 7 * 1440 }, { method: 'popup', minutes: 1440 }, { method: 'popup', minutes: 60 }] },
  };
};

// tela Agenda: 30 dias, painel + Google
function desenhaAgenda() {
  const lig = gLigado();
  $('#agStatus').innerHTML = lig
    ? '<span class="selo f">Google Agenda conectado</span> <button class="link" type="button" id="agSair">desconectar</button>'
    : '<span class="selo o">Google Agenda desconectado</span>';
  $('#agConectar').hidden = lig;
  $('#agAtualizar').hidden = !lig;
  desenhaQtd();
  const h = hojeISO(), fim = somaDias(h, 30), itens = [];
  est.prazos.filter(x => !x.cumprido_em && x.vencimento <= fim).forEach(x => itens.push({ dia: x.vencimento < h ? h : x.vencimento, hora: '', tipo: x.vencimento < h ? 'vencido' : x.vencimento === h ? 'fatal' : 'prazo', abre: 'prazo:' + x.id, titulo: x.ato, sub: [x.cliente, x.processo].filter(Boolean).join(' · ') }));
  est.aud.filter(x => x.quando.slice(0, 10) >= h && x.quando.slice(0, 10) <= fim).forEach(x => { const d = new Date(x.quando); itens.push({ dia: x.quando.slice(0, 10), hora: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), tipo: 'audiência', abre: 'aud:' + x.id, titulo: `${x.tipo} · ${x.cliente}`, sub: [x.processo, x.juizo].filter(Boolean).join(' · ') }); });
  est.tarefas.filter(t => t.situacao !== 'feito' && t.prazo && t.prazo <= fim).forEach(t => itens.push({ dia: t.prazo < h ? h : t.prazo, hora: '', tipo: 'tarefa', abre: 'tarefa:' + t.id, titulo: t.titulo, sub: '' }));
  (est.google || []).filter(e => e.dia >= h && e.dia <= fim && !jaNoPainel(e)).forEach(e => itens.push({ ...e, tipo: e.tipo === 'audiência' ? 'audiência' : 'google' }));
  itens.sort((a, b) => (a.dia + (a.hora || '00:00')).localeCompare(b.dia + (b.hora || '00:00')));
  itens.splice(est.qtd?.agenda || 20);
  const porDia = new Map(); itens.forEach(x => { if (!porDia.has(x.dia)) porDia.set(x.dia, []); porDia.get(x.dia).push(x); });
  $('#agLista').innerHTML = porDia.size ? [...porDia].map(([dia, xs]) => {
    const d = new Date(dia + 'T12:00:00'), rot = dia === h ? 'Hoje' : dia === somaDias(h, 1) ? 'Amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
    return `<div class="ag-dia"><div class="ag-rot">${esc(rot)}</div><div>${xs.map(x => `<div class="ag-item t-${x.tipo.replace(/\W/g, '')}${x.abre || x.link ? ' clicavel' : ''}"${x.abre ? ` data-abre="${x.abre}" tabindex="0" role="button" title="Abrir"` : x.link ? ` data-link="${esc(x.link)}" tabindex="0" role="button" title="Abrir no Google Agenda"` : ''}>
      <span class="ag-hora num">${esc(x.hora || '')}</span><span class="ag-tipo">${esc(x.tipo === 'google' ? 'agenda' : x.tipo)}</span>
      <div><b>${esc(x.titulo)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div>${x.link ? `<a class="link" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">abrir</a>` : ''}</div>`).join('')}</div></div>`;
  }).join('') : '<div class="vazio">Nada nos próximos 30 dias.</div>';
}
$('#agConectar').addEventListener('click', e => ocupado(e.currentTarget, async () => {
  try { await conectarGoogle(); $('#agMsg').hidden = true; await lerGoogle(); desenhaAgenda(); desenhaGeral(); desenhaClientes(); }
  catch (err) { $('#agMsg').hidden = false; $('#agMsg').textContent = traduz(err); }
}));
$('#agAtualizar').addEventListener('click', e => ocupado(e.currentTarget, async () => { await lerGoogle(); desenhaAgenda(); desenhaGeral(); desenhaClientes(); }));
$('#agStatus').addEventListener('click', e => { if (e.target.id === 'agSair') desligarGoogle(); });

// ---------- Maya: assistente do painel (sem IA externa; responde com os dados do próprio painel) ----------
const mayaSugestoes = ['Resumo do dia', 'O que vence esta semana?', 'Prazos vencidos', 'Próximas audiências', 'Tarefas atrasadas', 'Intimações a analisar'];
function mayaMsg(html, quem = 'maya') {
  const d = document.createElement('div'); d.className = 'mm ' + quem; d.innerHTML = html;
  $('#mayaCorpo').appendChild(d); $('#mayaCorpo').scrollTop = 1e6;
}
const li = xs => `<ul>${xs.map(x => `<li>${x}</li>`).join('')}</ul>`;
const fPrazo = x => `<b>${esc(x.ato)}</b> · ${esc(x.cliente)} · ${br(x.vencimento)}${x.vencimento < hojeISO() ? ' <span class="selo v">vencido</span>' : x.vencimento === hojeISO() ? ' <span class="selo h">fatal</span>' : ''}`;
const fAud = x => `<b>${new Date(x.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</b> · ${esc(x.tipo)} · ${esc(x.cliente)}${x.processo ? ' · ' + esc(x.processo) : ''}`;
const irPara = (sec, txt) => `<button class="link" type="button" data-maya-ir="${sec}">${txt}</button>`;
function janelaDias(t) {
  const h = hojeISO();
  if (/amanh/.test(t)) return [somaDias(h, 1), somaDias(h, 1), 'amanhã'];
  if (/\bhoje\b|\bfata(l|is)\b/.test(t)) return [h, h, 'hoje (fatais)'];
  if (/proxim[ao] semana/.test(t)) { const w = new Date(h + 'T12:00:00Z').getUTCDay(); const seg = somaDias(h, 8 - (w || 7)); return [seg, somaDias(seg, 6), 'na próxima semana']; }
  if (/\bmes\b/.test(t)) return [h, somaDias(h, 30), 'nos próximos 30 dias'];
  const m = t.match(/(\d{1,3}) dias/); if (m) return [h, somaDias(h, Number(m[1])), `nos próximos ${m[1]} dias`];
  return [h, fimSemana(), 'até sexta'];
}
function achaCliente(t) {
  const dig = soDig(t);
  if (dig.length >= 7) { const p = est.procs.find(x => soDig(x.numero).includes(dig)); if (p) return est.clientes.find(c => c.id === p.cliente_id); }
  const pal = t.replace(/\b(cliente|processos?|do|da|de|dos|das|o|a|sobre|que|temos|tem|qual|quais|me|fala|mostra|mostre|situacao|resumo)\b/g, ' ').trim().split(/\s+/).filter(w => w.length > 2);
  if (!pal.length) return null;
  const nota = c => { const n = sem(c.nome + ' ' + (c.nome_completo || '')); return pal.filter(w => n.includes(w)).length; };
  const melhor = est.clientes.map(c => [c, nota(c)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return melhor.length ? melhor[0][0] : null;
}
function fichaCliente(c) {
  const ps = procsDe(c), lig = ligadosDe(c);
  const tar = est.tarefas.filter(t => t.cliente_id === c.id && t.situacao !== 'feito');
  return `<b>${esc(c.nome)}</b>${c.nome_completo && c.nome_completo !== c.nome ? ` (${esc(c.nome_completo)})` : ''} · ${esc(c.situacao)}${c.areas.length ? ' · ' + esc(c.areas.join(', ')) : ''}
    ${c.resumo ? `<p>${esc(c.resumo)}</p>` : ''}
    ${ps.length ? `<p>${plural(ps.length, 'processo', 'processos')}:</p>${li(ps.map(p => `${esc(p.numero)}${p.natureza ? ' · ' + esc(p.natureza) : ''}${p.parte_contraria ? ' · x ' + esc(p.parte_contraria) : ''}`))}` : '<p>Nenhum processo cadastrado.</p>'}
    ${lig.prazos.length ? `<p>Prazos em aberto:</p>${li(lig.prazos.map(fPrazo))}` : ''}
    ${lig.aud.length ? `<p>Audiências:</p>${li(lig.aud.map(fAud))}` : ''}
    ${tar.length ? `<p>Tarefas abertas:</p>${li(tar.map(t => esc(t.titulo)))}` : ''}
    <p>${irPara('cliente:' + c.id, 'Abrir o cartão do cliente')}</p>`;
}
function mayaResponde(pergunta) {
  const t = sem(pergunta), h = hojeISO(), abertos = est.prazos.filter(x => !x.cumprido_em), adm = est.perfil.papel === 'adm';
  if (/^(oi|ola|bom dia|boa tarde|boa noite|ajuda|o que voce faz)/.test(t))
    return `Olá! Eu respondo com os dados do painel, sem enviar nada para fora. Experimente:${li(['"Resumo do dia"', '"O que vence amanhã?"', '"Processos do cliente Maria"', '"Processo 8005226"', '"Tarefas atrasadas"', adm ? '"Quanto tenho a receber?"' : '"Intimações a analisar"'])}`;
  if (/resumo|meu dia|bom dia/.test(t)) {
    const venc = abertos.filter(x => x.vencimento < h), hoje = abertos.filter(x => x.vencimento === h);
    const aud = est.aud.filter(x => x.quando.slice(0, 10) === h), intim = est.intim.filter(x => x.situacao === 'a analisar');
    const tarA = est.tarefas.filter(x => x.situacao !== 'feito' && x.prazo && x.prazo < h);
    const goo = (est.google || []).filter(e => e.dia === h);
    return `Resumo de hoje, ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}:${li([
      `${plural(venc.length, 'prazo vencido', 'prazos vencidos')}${venc.length ? ': ' + venc.slice(0, 3).map(x => esc(x.ato) + ' (' + esc(x.cliente) + ')').join('; ') : ''}`,
      `${plural(hoje.length, 'prazo vence', 'prazos vencem')} hoje${hoje.length ? ': ' + hoje.map(x => esc(x.ato) + ' (' + esc(x.cliente) + ')').join('; ') : ''}`,
      `${plural(aud.length, 'audiência', 'audiências')} hoje${aud.length ? ': ' + aud.map(x => new Date(x.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ' ' + esc(x.cliente)).join('; ') : ''}`,
      goo.length ? `${plural(goo.length, 'compromisso', 'compromissos')} no Google Agenda: ${goo.map(e => (e.hora ? e.hora + ' ' : '') + esc(e.titulo)).join('; ')}` : '',
      `${plural(intim.length, 'intimação', 'intimações')} a analisar`,
      `${plural(tarA.length, 'tarefa atrasada', 'tarefas atrasadas')}`,
    ].filter(Boolean))}`;
  }
  if (/vencid|atrasad/.test(t) && !/tarefa/.test(t)) {
    const xs = abertos.filter(x => x.vencimento < h);
    return xs.length ? `${plural(xs.length, 'prazo vencido', 'prazos vencidos')} em aberto:${li(xs.map(fPrazo))}${irPara('prazos:vencidos', 'Ver em Prazos')}` : 'Nenhum prazo vencido em aberto.';
  }
  if (/prazo|vence|vencimento/.test(t)) {
    const [de, ate, rot] = janelaDias(t), xs = abertos.filter(x => x.vencimento >= de && x.vencimento <= ate);
    return xs.length ? `Prazos ${rot}:${li(xs.map(fPrazo))}` : `Nenhum prazo em aberto ${rot}.`;
  }
  if (/audiencia/.test(t)) {
    const [de, ate, rot] = /hoje|amanh|semana|mes|dias/.test(t) ? janelaDias(t) : [h, somaDias(h, 60), 'nos próximos 60 dias'];
    const xs = est.aud.filter(x => x.quando.slice(0, 10) >= de && x.quando.slice(0, 10) <= ate);
    const gs = (est.google || []).filter(e => e.tipo === 'audiência' && e.dia >= de && e.dia <= ate && !xs.some(x => x.quando.slice(0, 10) === e.dia));
    return xs.length || gs.length ? `Audiências ${rot}:${li([...xs.map(fAud), ...gs.map(e => `<b>${br(e.dia)} ${esc(e.hora)}</b> · ${esc(e.titulo)} <small>(Google Agenda)</small>`)])}` : `Nenhuma audiência ${rot}.`;
  }
  if (/intima|publica/.test(t)) {
    const xs = est.intim.filter(x => x.situacao === 'a analisar');
    return xs.length ? `${plural(xs.length, 'intimação', 'intimações')} a analisar:${li(xs.slice(0, 8).map(x => `${br(x.disponibilizacao)} · ${esc(x.tipo || 'Comunicação')} · ${esc(x.processo || '')}`))}${irPara('intimacoes', 'Abrir Intimações')}` : 'Nenhuma intimação a analisar. Quer que eu lembre de clicar em "Buscar publicações"?';
  }
  if (/tarefa/.test(t)) {
    let xs = est.tarefas.filter(x => x.situacao !== 'feito'), rot = 'abertas';
    if (/atrasad/.test(t)) { xs = xs.filter(x => x.prazo && x.prazo < h); rot = 'atrasadas'; }
    if (/minha/.test(t)) { xs = xs.filter(x => x.responsavel === est.perfil.id); rot = 'suas, abertas'; }
    return xs.length ? `Tarefas ${rot}:${li(xs.map(x => `<b>${esc(x.titulo)}</b>${x.prazo ? ' · até ' + br(x.prazo) : ''} · ${esc(x.prioridade)}`))}${irPara('tarefas', 'Abrir Tarefas')}` : `Nenhuma tarefa ${rot}.`;
  }
  if (/receber|financeiro|receita|honorario|despesa|pagar|caixa/.test(t)) {
    if (!adm) return 'O financeiro é restrito ao administrador.';
    const ab = est.lanc.filter(l => l.tipo === 'receita' && !l.pago_em), venc = ab.filter(l => l.vencimento < h), mes = ab.filter(l => mesDe(l.vencimento) === mesDe(h));
    const soma = xs => brl(xs.reduce((s, l) => s + Number(l.valor), 0));
    return `A receber: ${soma(ab)} no total (${plural(ab.length, 'lançamento', 'lançamentos')}).${li([`neste mês: ${soma(mes)}`, `em atraso: ${soma(venc)}${venc.length ? ' (' + venc.slice(0, 4).map(l => esc(est.clientes.find(c => c.id === l.cliente_id)?.nome || l.categoria)).join(', ') + ')' : ''}`])}${irPara('financeiro', 'Abrir Financeiro')}`;
  }
  const c = achaCliente(t);
  if (c) return fichaCliente(c);
  const q = pergunta.trim();
  if (q.length >= 3) {
    const cs = est.clientes.filter(x => bateBusca(x, q)).slice(0, 6);
    if (cs.length) return `Encontrei:${li(cs.map(x => `${irPara('cliente:' + x.id, esc(x.nome))} · ${plural(procsDe(x).length, 'processo', 'processos')}`))}`;
  }
  return 'Não entendi essa. Pergunte sobre prazos, audiências, intimações, tarefas, um cliente pelo nome ou um processo pelo número.';
}
function abreMaya() {
  $('#mayaJanela').hidden = false; $('#mayaBotao').setAttribute('aria-expanded', 'true');
  if (!$('#mayaCorpo').children.length) {
    const nome = (est.perfil.nome || '').split(' ').slice(0, 2).join(' ');
    mayaMsg(`Olá, ${esc(nome)}! Eu sou a Maya. Posso te dizer o que vence, as audiências, as tarefas e tudo sobre um cliente ou processo. Por onde começamos?`);
  }
  $('#mayaSug').innerHTML = mayaSugestoes.map(s => `<button type="button" class="chip-b">${esc(s)}</button>`).join('');
  $('#mayaTexto').focus();
}
$('#mayaBotao').addEventListener('click', () => ($('#mayaJanela').hidden ? abreMaya() : ($('#mayaJanela').hidden = true, $('#mayaBotao').setAttribute('aria-expanded', 'false'))));
$('#mayaFechar').addEventListener('click', () => { $('#mayaJanela').hidden = true; $('#mayaBotao').setAttribute('aria-expanded', 'false'); $('#mayaBotao').focus(); });
function mayaPergunta(txt) {
  if (!txt.trim()) return;
  mayaMsg(esc(txt), 'eu');
  const dig = document.createElement('div'); dig.className = 'mm maya digitando'; dig.innerHTML = '<span></span><span></span><span></span>'; $('#mayaCorpo').appendChild(dig);
  setTimeout(() => { dig.remove(); let r; try { r = mayaResponde(txt); } catch (e) { console.error(e); r = 'Tive um problema para ler os dados agora. Tente de novo em instantes.'; } mayaMsg(r); }, 380);
}
$('#mayaForm').addEventListener('submit', e => { e.preventDefault(); const t = $('#mayaTexto').value; $('#mayaTexto').value = ''; mayaPergunta(t); });
$('#mayaSug').addEventListener('click', e => { const b = e.target.closest('.chip-b'); if (b) mayaPergunta(b.textContent); });
$('#mayaCorpo').addEventListener('click', e => {
  const b = e.target.closest('[data-maya-ir]'); if (!b) return;
  const [sec, arg] = b.dataset.mayaIr.split(':');
  if (sec === 'cliente') {
    const c = est.clientes.find(x => x.id === Number(arg)); aba('clientes');
    est.buscaC = c.nome; $('#cliBusca').value = c.nome; desenhaClientes();
    const el = document.querySelector(`[data-cli="${arg}"]`); if (el) { el.open = true; el.scrollIntoView({ block: 'start' }); }
  } else { if (sec === 'prazos' && arg) { est.filtroP = arg; desenhaPrazos(); } aba(sec); }
  if (matchMedia('(max-width:640px)').matches) $('#mayaJanela').hidden = true;
});

// ---------- lixeira (só adm) ----------
const lixoTabs = {
  prazos: ['Prazo', x => `${x.ato} · ${x.cliente}`], audiencias: ['Audiência', x => `${x.tipo} · ${x.cliente}`],
  tarefas: ['Tarefa', x => x.titulo], clientes: ['Cliente', x => x.nome], processos: ['Processo', x => x.numero],
  intimacoes: ['Intimação', x => `${x.processo || ''} · ${br(x.disponibilizacao)}`], lancamentos: ['Lançamento', x => `${x.categoria} · ${brl(x.valor)}`],
};
async function carregarLixeira() {
  const rs = await Promise.all(Object.keys(lixoTabs).map(t => sb.from(t).select('*').not('apagado_em', 'is', null).order('apagado_em', { ascending: false })));
  est.lixo = rs.flatMap((r, i) => (r.data || []).map(x => ({ tabela: Object.keys(lixoTabs)[i], item: x })));
  $('#bLixo').hidden = !est.lixo.length; $('#bLixo').textContent = est.lixo.length;
  const resta = d => Math.max(0, 30 - Math.floor((Date.now() - new Date(d)) / 864e5));
  $('#listaLixo').innerHTML = est.lixo.length ? '<div class="lista">' + est.lixo.map(({ tabela, item }) => `<div class="item">
      <div class="data num">${br(item.apagado_em)}<small>${resta(item.apagado_em)} dias restantes</small></div>
      <div><b>${esc(lixoTabs[tabela][1](item))}</b><div class="meta"><span class="selo o">${lixoTabs[tabela][0]}</span></div></div>
      <div class="acoes"><button class="btn ok peq" data-lx="restaurar" data-t="${tabela}" data-id="${item.id}">Restaurar</button>
        <button class="btn nao peq" data-lx="excluir" data-t="${tabela}" data-id="${item.id}">Excluir agora</button></div></div>`).join('') + '</div>'
    : '<div class="lista"><div class="vazio">A lixeira está vazia.</div></div>';
}
$('#listaLixo').addEventListener('click', async e => {
  const b = e.target.closest('[data-lx]'); if (!b) return;
  const t = b.dataset.t, id = Number(b.dataset.id);
  if (b.dataset.lx === 'excluir' && !(await confirmar({ titulo: 'Excluir para sempre?', texto: 'Esta exclusão não pode ser desfeita.' + (t === 'clientes' ? ' Os processos deste cliente também serão excluídos.' : ''), ok: 'Excluir para sempre', perigo: true }))) return;
  await ocupado(b, async () => {
    const r = b.dataset.lx === 'restaurar' ? await sb.from(t).update({ apagado_em: null }).eq('id', id) : await sb.from(t).delete().eq('id', id);
    if (r.error) alertaTopo(traduz(r.error));
    await carregar();
  });
});

// botões de cima do Painel geral: sem busca, levam à tela; com busca, filtram o resultado
$('#filtrosBusca').addEventListener('click', e => {
  const b = e.target.closest('[data-tb]'); if (!b || $('#buscaGeral').value.trim().length >= 2) return;
  e.stopImmediatePropagation();
  if (b.dataset.tb === 'tudo') return $('#buscaGeral').focus();
  aba(b.dataset.tb);
}, true);

// quantidade de itens por caixa (4, 10 ou 15), lembrada neste aparelho
est.qtd = { ag: 10, pri: 10, agenda: 20 };
try { Object.assign(est.qtd, JSON.parse(localStorage.getItem('qtdCaixas') || '{}')); } catch {}
function desenhaQtd() {
  $$('.qtd-sel').forEach(el => { const k = el.dataset.qtd;
    el.innerHTML = [5, 10, 15, 20].map(n => `<button type="button" data-n="${n}" aria-pressed="${est.qtd[k] === n}" aria-label="Mostrar ${n} itens">${n}</button>`).join(''); });
}
document.addEventListener('click', e => {
  const b = e.target.closest('.qtd-sel [data-n]'); if (!b) return;
  est.qtd[b.closest('.qtd-sel').dataset.qtd] = Number(b.dataset.n);
  try { localStorage.setItem('qtdCaixas', JSON.stringify(est.qtd)); } catch {}
  desenhaGeral(); desenhaAgenda();
});

// ---------- concluídas: histórico do que foi resolvido ----------
est.concTipo = 'todas';
const tiposConc = { todas: 'Todas', prazo: 'Prazos cumpridos', tarefa: 'Tarefas feitas', audiencia: 'Audiências realizadas', intimacao: 'Intimações tratadas', lancamento: 'Lançamentos pagos' };
function itensConcluidos() {
  const agora = new Date().toISOString(), xs = [];
  est.prazos.filter(x => x.cumprido_em).forEach(x => xs.push({ tipo: 'prazo', quando: x.cumprido_em, titulo: x.ato, sub: [x.cliente, x.processo, 'vencia ' + br(x.vencimento), x.cumprido_por_nome && 'cumprido por ' + x.cumprido_por_nome].filter(Boolean).join(' · '), obs: x.cumprimento_comentario, id: x.id, atraso: x.cumprido_em.slice(0, 10) > x.vencimento }));
  est.tarefas.filter(t => t.situacao === 'feito').forEach(t => { const c = est.clientes.find(k => k.id === t.cliente_id);
    xs.push({ tipo: 'tarefa', quando: t.concluida_em || t.criado_em, titulo: t.titulo, sub: [c?.nome, t.concluida_por_nome ? 'concluída por ' + t.concluida_por_nome : t.responsavel && nomeDe(t.responsavel), t.concluida_em && 'às ' + dataHora(t.concluida_em).slice(-5)].filter(Boolean).join(' · '), obs: t.conclusao_comentario, id: t.id }); });
  est.aud.filter(x => x.quando < agora).forEach(x => xs.push({ tipo: 'audiencia', quando: x.quando, titulo: `${x.tipo} · ${x.cliente}`, sub: [x.processo, x.juizo].filter(Boolean).join(' · '), id: x.id }));
  est.intim.filter(x => x.situacao !== 'a analisar').forEach(x => xs.push({ tipo: 'intimacao', quando: x.disponibilizacao + 'T12:00:00', titulo: `${x.tipo || 'Comunicação'} · ${x.processo || ''}`, sub: [x.orgao, x.situacao].filter(Boolean).join(' · '), id: x.id }));
  if (est.perfil.papel === 'adm') est.lanc.filter(l => l.pago_em).forEach(l => { const c = est.clientes.find(k => k.id === l.cliente_id);
    xs.push({ tipo: 'lancamento', quando: l.pago_em + 'T12:00:00', titulo: `${l.categoria} · ${brl(l.valor)}`, sub: [c?.nome, l.tipo === 'receita' ? 'recebido' : 'pago', l.parcela && 'parcela ' + l.parcela].filter(Boolean).join(' · '), id: l.id }); });
  return xs.sort((a, b) => b.quando.localeCompare(a.quando));
}
function desenhaConcluidas() {
  const per = Number($('#concPer').value), q = sem($('#concBusca').value);
  const lim = per ? new Date(Date.now() - per * 864e5).toISOString() : '';
  const todos = itensConcluidos().filter(x => !lim || x.quando >= lim);
  const tipos = Object.keys(tiposConc).filter(k => k !== 'lancamento' || est.perfil.papel === 'adm');
  $('#filtrosConc').innerHTML = tipos.map(k => `<button type="button" data-ct="${k}" aria-pressed="${est.concTipo === k}">${tiposConc[k]}<span class="n num">${k === 'todas' ? todos.length : todos.filter(x => x.tipo === k).length}</span></button>`).join('');
  const lista = todos.filter(x => (est.concTipo === 'todas' || x.tipo === est.concTipo) && (!q || sem(x.titulo + ' ' + x.sub).includes(q)));
  const rot = { prazo: 'prazo', tarefa: 'tarefa', audiencia: 'audiência', intimacao: 'intimação', lancamento: 'financeiro' };
  $('#listaConc').innerHTML = lista.length ? lista.slice(0, 300).map(x => `<div class="item feito-hist">
      <div class="data num">${br(x.quando)}<small>${esc(rot[x.tipo])}</small></div>
      <div><b>${esc(x.titulo)}</b><div class="meta"><span>${esc(x.sub)}</span>${x.atraso ? '<span class="selo h">cumprido após o vencimento</span>' : ''}</div>${x.obs ? `<p class="conc-obs">${esc(x.obs)}</p>` : ''}</div>
      <div class="acoes">${x.tipo === 'prazo' ? `<button class="btn sec peq" data-cr="prazos" data-id="${x.id}">Reabrir</button>` : x.tipo === 'tarefa' ? `<button class="btn sec peq" data-cr="tarefas" data-id="${x.id}">Reabrir</button>` : ''}</div>
    </div>`).join('') : '<div class="vazio">Nada concluído neste período.</div>';
}
$('#filtrosConc').addEventListener('click', e => { const b = e.target.closest('[data-ct]'); if (b) { est.concTipo = b.dataset.ct; desenhaConcluidas(); } });
$('#concBusca').addEventListener('input', desenhaConcluidas);
$('#concPer').addEventListener('change', desenhaConcluidas);
$('#listaConc').addEventListener('click', async e => {
  const b = e.target.closest('[data-cr]'); if (!b) return;
  await ocupado(b, async () => {
    const id = Number(b.dataset.id);
    const r = b.dataset.cr === 'prazos' ? await sb.from('prazos').update({ cumprido_em: null }).eq('id', id)
      : await sb.from('tarefas').update({ situacao: 'a fazer', concluida_em: null }).eq('id', id);
    if (r.error) alertaTopo(traduz(r.error));
    await carregar();
  });
});

// ---------- copiar número de processo e ID com um clique ----------
// Acha, em qualquer tela, números CNJ (com ou sem máscara) e "ID 123456" e põe um botão de copiar ao lado.
const reCopia = /\b(\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}|\d{20})\b|\b(?:ID|Id)\s?(\d{6,12})\b/g;
const PULAR = new Set(['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'SCRIPT', 'STYLE', 'LABEL', 'H1', 'TITLE']);
const ICONE_COPIA = '<svg class="i" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
function marcaCopiaveis(raiz) {
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, { acceptNode: n => {
    for (let e = n.parentElement; e && e !== raiz.parentElement; e = e.parentElement) if (PULAR.has(e.tagName) || e.classList.contains('copiavel') || e.id === 'avisoFlut' || e.isContentEditable) return NodeFilter.FILTER_REJECT;
    reCopia.lastIndex = 0; return reCopia.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
  } });
  const nos = []; while (w.nextNode()) nos.push(w.currentNode);
  for (const n of nos) {
    const t = n.nodeValue, frag = document.createDocumentFragment(); let ult = 0; reCopia.lastIndex = 0; let m;
    while ((m = reCopia.exec(t))) {
      frag.append(t.slice(ult, m.index));
      const valor = m[1] || m[2], rot = m[1] ? 'número do processo' : 'ID';
      const sp = document.createElement('span'); sp.className = 'copiavel';
      sp.innerHTML = `${esc(m[0])}<button type="button" class="copia" data-copia="${esc(valor)}" aria-label="Copiar ${rot} ${esc(valor)}" title="Copiar ${rot}">${ICONE_COPIA}</button>`;
      frag.append(sp); ult = m.index + m[0].length;
    }
    frag.append(t.slice(ult)); n.replaceWith(frag);
  }
}
let copiaPend = null;
new MutationObserver(() => { clearTimeout(copiaPend); copiaPend = setTimeout(() => marcaCopiaveis(document.body), 60); })
  .observe(document.body, { childList: true, subtree: true, characterData: true });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-copia]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const v = b.dataset.copia;
  const reserva = () => { const ta = document.createElement('textarea'); ta.value = v; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove(); };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(v).catch(reserva); else reserva();
  b.classList.add('ok'); b.title = 'Copiado'; avisoDesfazer('Copiado: ' + b.dataset.copia);
  setTimeout(() => { b.classList.remove('ok'); b.title = 'Copiar'; }, 1500);
}, true);

// ---------- saída automática por inatividade (60 min) ----------
let ultimoUso = Date.now();
['click', 'keydown', 'pointermove', 'touchstart'].forEach(ev => document.addEventListener(ev, () => (ultimoUso = Date.now()), { passive: true }));
setInterval(async () => {
  if ($('#telaPainel').hidden || Date.now() - ultimoUso < 60 * 60000) return;
  await sb.auth.signOut(); passo('entrar');
  erro($('#fEntrar'), 'Sessão encerrada após 1 hora sem uso. Entre de novo.');
}, 60000);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// ---------- início ----------
sb.auth.onAuthStateChange(ev => {
  if (ev === 'SIGNED_OUT') passo('entrar');
  if (ev === 'PASSWORD_RECOVERY') setTimeout(abrirNovaSenha, 0);
});
rotear().catch(e => { passo('entrar'); erro($('#fEntrar'), e); });

// compromisso do Google que repete uma audiência ou prazo já lançado no painel (mesmo dia e mesmo processo ou cliente)
function jaNoPainel(e) {
  const t = soDig(e.texto || ''), s = sem(e.texto || '');
  const bate = (proc, cli) => (proc && soDig(proc).length >= 15 && t.includes(soDig(proc))) || (cli && cli.length > 3 && s.includes(sem(cli)));
  return est.aud.some(x => x.quando.slice(0, 10) === e.dia && bate(x.processo, x.cliente))
    || est.prazos.some(x => !x.cumprido_em && x.vencimento === e.dia && bate(x.processo, x.cliente));
}

// menu da janela estreita: toque fora da coluna fecha
document.addEventListener('click', e => {
  const l = $('#lateral');
  if (!l.classList.contains('aberta') || l.contains(e.target) || e.target.closest('#abreMenu')) return;
  l.classList.remove('aberta'); $('#abreMenu').setAttribute('aria-expanded', 'false');
});

// cadastro de processo de dentro da tarefa, com busca no DJEN e no DataJud (03/12/2026)
let procDaTarefa = false;
$('#tNovoProc').addEventListener('click', () => {
  const c = est.clientes.find(x => x.id === Number($('#tCli').value));
  if (!c) return erro($('#fTar'), 'Escolha o cliente antes de cadastrar o processo.');
  erro($('#fTar'), ''); abrirProc(c); procDaTarefa = true;
});
const tituloBr = s => String(s || '').toLowerCase().replace(/(^|[\s(\/-])(\p{L})/gu, (m, a, l) => a + l.toUpperCase()).replace(/\b(De|Da|Do|Das|Dos|E|Em|Na|No)\b/g, w => w.toLowerCase());
const dataDj = v => { const t = String(v || ''); return /^\d{8}/.test(t) ? t.slice(0, 4) + '-' + t.slice(4, 6) + '-' + t.slice(6, 8) : t.slice(0, 10); };
async function buscaDjenProc(dig) {
  const r = await fetch('https://comunicaapi.pje.jus.br/api/v1/comunicacao?' + new URLSearchParams({ numeroProcesso: dig, itensPorPagina: '5', pagina: '1' }), { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(r.status === 429 ? 'DJEN ocupado' : 'DJEN erro ' + r.status);
  return (await r.json()).items || [];
}
// uma tentativa no DataJud: devolve os dados, null (não existe) ou lança erro; erro.definitivo = não adianta repetir
async function tentaDatajud(dig) {
  const fim = m => Object.assign(new Error(m), { definitivo: true });
  const p = await sb.rpc('datajud_pedir', { p_numero: dig });
  if (p.error) throw /function|schema cache/i.test(p.error.message) ? fim('DataJud ainda não ligado no banco') : /dígitos|tribunal|autorizado/i.test(p.error.message) ? fim(p.error.message) : new Error(p.error.message);
  for (let i = 0; i < 20; i++) {
    await new Promise(ok => setTimeout(ok, 1500));
    const l = await sb.rpc('datajud_ler', { p_id: p.data });
    if (l.error) throw new Error(l.error.message);
    if (!l.data?.pronto) continue;
    if (l.data.status === 200) return l.data.corpo?.hits?.hits?.[0]?._source || null;
    // chave recusada não se resolve repetindo: parar e dizer
    if (l.data.status === 401 || l.data.status === 403) throw fim('indisponível, o CNJ recusou a chave de acesso');
    throw new Error(l.data.status === 429 ? 'sobrecarregado' : (l.data.erro || 'erro ' + l.data.status));
  }
  throw new Error('sem resposta');
}
// insiste até conseguir (intervalo crescente até 1 min), mesmo depois de salvar; para se o número mudar ou a página fechar
const djTentando = new Set();
function datajudAteConseguir(dig, avisa, aplica) {
  if (djTentando.has(dig)) return; djTentando.add(dig);
  (async () => {
    for (let n = 1; ; n++) {
      try { const f = await tentaDatajud(dig); djTentando.delete(dig); return aplica(f); }
      catch (err) {
        if (err.definitivo) { djTentando.delete(dig); return avisa('DataJud: ' + err.message); }
        const espera = Math.min(60, 5 * 2 ** Math.min(n - 1, 4));
        avisa(`DataJud: ${err.message}; nova tentativa em ${espera} s (tentativa ${n})`);
        await new Promise(ok => setTimeout(ok, espera * 1000));
      }
    }
  })();
}
async function completaProcSalvo(dig, campos) {
  const p = est.procs.find(x => soDig(x.numero) === dig); if (!p) return false;
  const upd = {}; for (const [k, v] of Object.entries(campos)) if (v && !p[k]) upd[k] = v;
  upd.datajud_em = new Date().toISOString();  // conta para o intervalo de 2 h da rotina
  const r = await sb.from('processos').update(upd).eq('id', p.id);
  if (!r.error) await carregar(); return !r.error;
}
$('#qBuscar').addEventListener('click', e => ocupado(e.currentTarget, async () => {
  const msg = $('#qMsg'), dig = soDig($('#qNum').value);
  msg.hidden = false;
  if (dig.length !== 20) { msg.textContent = 'Digite o número completo do processo (20 dígitos).'; return; }
  const poe = (sel, v) => { if (v && !$(sel).value.trim()) $(sel).value = String(v).slice(0, Number($(sel).maxLength) > 0 ? $(sel).maxLength : 600); };
  const aberto = () => $('#dProc').open && soDig($('#qNum').value) === dig;
  let djTxt = 'DJEN: buscando', ddTxt = 'DataJud: buscando';
  const mostra = () => { if (aberto()) msg.textContent = djTxt + ' · ' + ddTxt + '. Campos já preenchidos não são alterados.'; };
  mostra();
  datajudAteConseguir(dig, t => { ddTxt = t; mostra(); }, async fonte => {
    djOk.add(dig);
    if (!fonte) { ddTxt = 'DataJud: processo não encontrado'; return mostra(); }
    const ass = (fonte.assuntos || []).flat().map(a => a?.nome).filter(Boolean);
    const campos = { natureza: tituloBr(fonte.classe?.nome), juizo: tituloBr(fonte.orgaoJulgador?.nome),
      contexto: ass.length ? 'Assuntos: ' + ass.join(', ') + (fonte.dataAjuizamento ? '. Ajuizado em ' + br(dataDj(fonte.dataAjuizamento)) + '.' : '') : '' };
    if (aberto()) { poe('#qNat', campos.natureza); poe('#qJuizo', campos.juizo); poe('#qCtx', campos.contexto); ddTxt = 'DataJud: encontrado'; return mostra(); }
    if (await completaProcSalvo(dig, campos)) alertaTopo('DataJud respondeu: dados do processo ' + dig + ' completados.');
  });
  try {
    const it = (await buscaDjenProc(dig))[0];
    if (!it) djTxt = 'DJEN: nenhuma publicação deste número (comum no PROJUDI e em processo novo; preencha à mão e salve)';
    else if (aberto()) {
      if (it.numeroprocessocommascara) $('#qNum').value = it.numeroprocessocommascara;
      poe('#qNat', tituloBr(it.nomeClasse)); poe('#qJuizo', tituloBr(it.nomeOrgao) + (it.siglaTribunal ? ' (' + it.siglaTribunal + ')' : ''));
      const advs = new Set((it.destinatarioadvogados || []).map(a => sem(a.advogado?.nome || '')).filter(Boolean));
      const dest = (it.destinatarios || []).filter(d => d.nome && !advs.has(sem(d.nome)));
      const cliN = [procCli?.nome, procCli?.nome_completo].filter(Boolean).map(sem);
      const doCli = d => cliN.some(n => { const t = n.split(/\s+/).filter(x => x.length > 2); return t.length && t.every(x => sem(d.nome).includes(x)); });
      const polo = dest.find(doCli)?.polo;
      const outros = polo ? dest.filter(d => d.polo !== polo && !doCli(d)) : [];
      if (outros.length) { poe('#qParte', tituloBr(outros.map(d => d.nome).join('; '))); djTxt = 'DJEN: encontrado'; }
      else djTxt = 'DJEN: encontrado; partes ' + dest.map(d => tituloBr(d.nome)).join('; ') + ' (confira a parte contrária)';
    }
  } catch (err) { djTxt = 'DJEN: ' + err.message; }
  mostra();
}));

const djOk = new Set();  // números que o DataJud já respondeu nesta sessão (a rotina só volta a eles depois de 2 h)

// intimações e tarefas (03/12/2026): a tarefa ligada à intimação; criar as que faltam de uma vez
function tarDaIntim(x) { return est.tarefas.find(t => t.intimacao_id === x.id); }
$('#tarFaltam').addEventListener('click', e => ocupado(e.currentTarget, async () => {
  const xs = est.intim.filter(x => !tarDaIntim(x)); let erros = 0;
  for (const x of xs) { const r = await sb.rpc('intimacao_tarefa_criar', { p_id: x.id }); if (r.error) erros++; }
  if (erros) alertaTopo(`${erros} tarefa(s) não foram criadas. Tente de novo.`);
  await carregar();
}));

// ================= gestão em equipe e métricas (03/12/2026) =================
const FUNCOES = ['advogado', 'assistente', 'secretaria', 'financeiro'];
function podeFin() { const p = est.perfil; return p?.papel === 'adm' || (p?.funcoes || []).includes('financeiro'); }
$('#listaMembros').addEventListener('change', async e => {
  const box = e.target.closest('[data-funcoes]'); if (!box) return;
  const funcoes = [...box.querySelectorAll('input:checked')].map(i => i.value);
  const r = await sb.from('perfis').update({ funcoes }).eq('id', box.dataset.funcoes);
  if (r.error) { alertaTopo(traduz(r.error)); await carregar(); }
});

// revisão: enviar, aprovar, devolver
function desenhaRevisao(t) {
  const eu = est.perfil.id, adm = est.perfil.papel === 'adm', souRev = t.revisor === eu || (!t.revisor && adm);
  let h = '';
  if (t.situacao === 'a fazer' || t.situacao === 'fazendo') h = '<button class="btn sec peq" type="button" data-rev="enviar">Enviar para revisão</button><small class="nota-in">avisa o revisor (o titular, se ninguém foi escolhido)</small>';
  else if (t.situacao === 'em revisão') h = souRev
    ? '<button class="btn ok peq" type="button" data-rev="aprovar">Aprovar</button><button class="btn sec peq" type="button" data-rev="aprovar-prot">Aprovar e gerar "Protocolar"</button><button class="btn nao peq" type="button" data-rev="devolver">Devolver com comentário</button>'
    : `<small class="nota-in">Aguardando a revisão de ${esc(t.revisor ? nomeDe(t.revisor) : 'titular')}.</small>`;
  $('#dtRev').innerHTML = h; $('#dtRev').hidden = !h;
}
$('#dtRev').addEventListener('click', e => {
  const b = e.target.closest('[data-rev]'); if (!b || !tarDet) return;
  const t = tarDet, acao = b.dataset.rev;
  ocupado(b, async () => {
    let r;
    if (acao === 'enviar') r = await sb.from('tarefas').update({ situacao: 'em revisão' }).eq('id', t.id);
    if (acao === 'devolver') {
      const txt = $('#dtCom').value.trim();
      if (!txt) { $('#dtCom').focus(); $('#dtCom').placeholder = 'Escreva aqui o que precisa ser ajustado e clique em Devolver de novo.'; return; }
      if (!(await comentar(t, txt))) return;
      r = await sb.from('tarefas').update({ situacao: 'fazendo' }).eq('id', t.id);
    }
    if (acao === 'aprovar' || acao === 'aprovar-prot') {
      r = await sb.from('tarefas').update({ situacao: 'feito', concluida_em: new Date().toISOString(), conclusao_comentario: 'Aprovada na revisão por ' + (est.perfil.nome || est.perfil.email) + '.' }).eq('id', t.id);
      if (!r.error && acao === 'aprovar-prot') r = await sb.from('tarefas').insert({ titulo: ('Protocolar: ' + t.titulo.replace(/^(Redigir|Minutar|Fazer)\s*:?\s*/i, '')).slice(0, 160), cliente_id: t.cliente_id, processo_id: t.processo_id, responsavel: t.responsavel, prazo: hojeISO(), prioridade: 'alta', participantes: t.participantes || [] });
    }
    if (r?.error) return alertaTopo(traduz(r.error));
    await carregar(); const nova = est.tarefas.find(x => x.id === t.id); if (nova) abrirDetalheTar(nova);
  });
});

// conversa da tarefa com @menção
async function carregarComs(t) {
  $('#dtComs').innerHTML = '<p class="nota-in">Carregando...</p>';
  const r = await sb.from('tarefa_comentarios').select('*').eq('tarefa_id', t.id).order('criado_em');
  if (tarDet?.id !== t.id) return;
  const xs = r.data || [];
  $('#dtComs').innerHTML = xs.length ? xs.map(c => `<div class="com"><b>${esc(nomeDe(c.autor) || 'alguém')}</b> <small>${dataHora(c.criado_em)}</small><p>${esc(c.texto).replace(/@([\p{L}]+)/gu, '<mark>@$1</mark>')}</p></div>`).join('')
    : '<p class="nota-in">Nenhum comentário ainda.</p>';
}
function mencoesDe(txt) {
  const nomes = [...txt.matchAll(/@([\p{L}]+)/gu)].map(m => sem(m[1]));
  return pessoas().filter(p => nomes.some(n => sem(p.nome || '').split(/\s+/).includes(n) || sem(p.email || '').startsWith(n))).map(p => p.id);
}
async function comentar(t, txt) {
  const r = await sb.from('tarefa_comentarios').insert({ tarefa_id: t.id, texto: txt, mencoes: mencoesDe(txt) });
  if (r.error) { alertaTopo(traduz(r.error)); return false; }
  $('#dtCom').value = ''; await carregarComs(t); return true;
}
$('#dtComentar').addEventListener('click', e => { const txt = $('#dtCom').value.trim(); if (txt && tarDet) ocupado(e.currentTarget, () => comentar(tarDet, txt)); });

// acompanhamento do processo até o trânsito em julgado
const ETAPAS = ['Pré-processual', 'Inicial em preparo', 'Conhecimento', 'Instrução', 'Sentença', 'Recurso', 'Cumprimento', 'Encerrado'];
const PROXIMA = {
  'Pré-processual': 'Reunir documentos, tentar solução extrajudicial e preparar a inicial.',
  'Inicial em preparo': 'Redigir, revisar e protocolar a inicial; avisar o cliente do protocolo.',
  'Conhecimento': 'Acompanhar citação e contestação; preparar réplica e audiência.',
  'Instrução': 'Preparar a instrução: testemunhas, oitiva da parte, provas e memoriais.',
  'Sentença': 'Ler a sentença, explicar ao cliente e decidir sobre embargos ou recurso.',
  'Recurso': 'Acompanhar o julgamento: contrarrazões, pauta, sustentação e embargos do acórdão.',
  'Cumprimento': 'Cobrar o pagamento: intimação, penhora, alvará, repasse ao cliente e êxito.',
  'Encerrado': 'Trânsito em julgado certificado; êxito cobrado, repasse feito e caso arquivado.',
};
function trilhaProc(p) {
  const i = Math.max(0, ETAPAS.indexOf(p.etapa || 'Conhecimento'));
  return `<div class="trilha" title="Etapa: ${esc(ETAPAS[i])}">${ETAPAS.map((e, k) => `<span class="${k < i ? 'ok' : k === i ? 'agora' : ''}">${k === 7 ? 'Trânsito' : esc(e)}</span>`).join('')}</div>
    <small class="trilha-prox">Próxima providência: ${esc(PROXIMA[ETAPAS[i]])}</small>${p.etapa_sugerida ? `<div class="etapa-sug"><span>Sugestão pelo movimento: <b>${esc(p.etapa_sugerida === 'Encerrado' ? 'Trânsito / encerrado' : p.etapa_sugerida)}</b>${p.etapa_motivo ? ` <small>(${esc(p.etapa_motivo)})</small>` : ''}</span><button class="btn ok peq" type="button" data-etapa="aprovar" data-id="${p.id}">Aprovar</button><button class="btn nao peq" type="button" data-etapa="recusar" data-id="${p.id}">Recusar</button></div>` : ''}`;
}

// ---------- métricas de prazos ----------
function diasUteisEntre(a, b) { // dias úteis (seg a sex) de a até b; negativo se b < a
  if (!a || !b) return null; let x = new Date(a + 'T12:00:00Z'), y = new Date(b + 'T12:00:00Z'), s = 1;
  if (y < x) { [x, y] = [y, x]; s = -1; } let n = 0;
  while (x < y) { x.setUTCDate(x.getUTCDate() + 1); const w = x.getUTCDay(); if (w && w !== 6) n++; }
  return n * s;
}
const diaLocal = ts => { const c = new Date(ts); c.setMinutes(c.getMinutes() - c.getTimezoneOffset()); return c.toISOString().slice(0, 10); };
function classePrazo(x) {
  if (!x.cumprido_em) return x.vencimento < hojeISO() ? 'perdido' : null;
  const ci = diaLocal(x.cumprido_em);
  if (ci > x.vencimento) return 'tardio';
  const folga = diasUteisEntre(ci, x.vencimento);
  return folga >= 2 ? 'folga' : folga >= 1 ? 'cima' : 'fatal';
}
const ROT_C = { folga: 'Com folga', cima: 'Em cima', fatal: 'No dia fatal', perdido: 'Perdido', tardio: 'Registro tardio' };
const CAUSAS = ['intimação vista tarde', 'cálculo errado', 'falta de documento do cliente', 'sistema fora do ar', 'sobrecarga', 'outro'];
function desenhaMetricas() {
  const per = Number($('#mPer').value), adm = est.perfil.papel === 'adm';
  $('#mPessoa').hidden = !adm;
  if (adm && !$('#mPessoa').options.length) $('#mPessoa').innerHTML = '<option value="">Toda a equipe</option>' + pessoas().map(p => `<option value="${p.id}">${esc(p.nome || p.email)}</option>`).join('');
  const pes = adm ? $('#mPessoa').value : '';
  const h = hojeISO(), desde = per ? somaDias(h, -per) : '0000';
  const quem = x => x.responsavel || x.cumprido_por || x.criado_por;
  const base = est.prazos.filter(x => (x.vencimento >= desde && x.vencimento <= h) || (x.cumprido_em && diaLocal(x.cumprido_em) >= desde))
    .filter(x => !pes || quem(x) === pes).map(x => ({ ...x, cl: classePrazo(x) })).filter(x => x.cl);
  const n = k => base.filter(x => x.cl === k).length, tot = base.length;
  const acerto = tot ? Math.round(100 * (n('folga') + n('cima')) / tot) : 0;
  const ant = base.filter(x => x.cumprido_em && x.cl !== 'tardio').map(x => diasUteisEntre(diaLocal(x.cumprido_em), x.vencimento));
  const lanc = est.prazos.filter(x => x.intimacao_id && x.criado_em && diaLocal(x.criado_em) >= desde).map(x => { const i = est.intim.find(y => y.id === x.intimacao_id); return i ? diasUteisEntre(i.disponibilizacao, diaLocal(x.criado_em)) : null; }).filter(v => v !== null);
  const med = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(1).replace('.', ',') : '–';
  const parada = est.intim.filter(i => i.situacao === 'a analisar' && i.criado_em && (Date.now() - new Date(i.criado_em)) > 864e5).length;
  $('#mKpis').innerHTML = [
    [tot ? acerto + '%' : '–', 'taxa de acerto (com folga + em cima)', !tot ? '' : acerto >= 90 ? 'ok' : acerto >= 75 ? 'h' : 'v'],
    [n('perdido'), 'prazos perdidos', n('perdido') ? 'v' : 'ok'],
    [n('tardio'), 'registros tardios', n('tardio') ? 'v' : 'ok'],
    [n('fatal'), 'cumpridos no dia fatal', n('fatal') ? 'h' : 'ok'],
    [med(ant), 'dias úteis de antecedência (média)', ''],
    [med(lanc), 'dias úteis da intimação ao lançamento (meta: até 1)', ''],
    [parada, 'intimações paradas há mais de 1 dia', parada ? 'v' : 'ok'],
  ].map(([v, t, c]) => `<div class="kpi m-${c}"><b class="num">${v}</b><span>${t}</span></div>`).join('');
  // semana a semana
  const semanas = []; for (let k = 11; k >= 0; k--) { const ini = somaDias(semanaDe(h), -7 * k); semanas.push([ini, somaDias(ini, 6)]); }
  const naSem = (a, b) => base.filter(x => x.vencimento >= a && x.vencimento <= b);
  const max = Math.max(1, ...semanas.map(([a, b]) => naSem(a, b).length));
  $('#mSemanas').innerHTML = semanas.map(([a, b]) => { const xs = naSem(a, b), c = ks => xs.filter(x => ks.includes(x.cl)).length;
    return `<div class="m-sem" title="Semana de ${br(a)}: ${xs.length} prazo(s)"><div class="m-pilha" data-h="${Math.round(100 * xs.length / max)}">${[['erro', ['perdido', 'tardio']], ['fatal', ['fatal']], ['cima', ['cima']], ['folga', ['folga']]].map(([cls, ks]) => c(ks) ? `<i class="m-c ${cls}" data-f="${c(ks)}"></i>` : '').join('')}</div><small>${br(a).slice(0, 5)}</small></div>`; }).join('');
  // a política de segurança do site barra style inline: alturas aplicadas pelo JS
  $$('#mSemanas [data-h]').forEach(e => (e.style.height = e.dataset.h + '%')); $$('#mSemanas [data-f]').forEach(e => (e.style.flex = e.dataset.f));
  // por pessoa
  const ids = [...new Set(base.map(quem))];
  $('#mPessoas').innerHTML = ids.length ? '<table class="m-tab"><tr><th>Pessoa</th><th>Prazos</th><th>Acerto</th><th>Antecedência</th><th>Erros</th></tr>' + ids.map(id => { const xs = base.filter(x => quem(x) === id), ok = xs.filter(x => ['folga', 'cima'].includes(x.cl)).length;
    const an = xs.filter(x => x.cumprido_em && x.cl !== 'tardio').map(x => diasUteisEntre(diaLocal(x.cumprido_em), x.vencimento));
    return `<tr><td>${esc(nomeDe(id) || '—')}</td><td class="num">${xs.length}</td><td class="num">${Math.round(100 * ok / xs.length)}%</td><td class="num">${med(an)}</td><td class="num">${xs.filter(x => ['perdido', 'tardio'].includes(x.cl)).length}</td></tr>`; }).join('') + '</table>' : '<p class="nota-in">Sem prazos no período.</p>';
  // onde mais aperta
  const pior = campo => { const g = {}; base.forEach(x => { const k = (x[campo] || '—').slice(0, 60); g[k] ??= { t: 0, r: 0 }; g[k].t++; if (x.cl !== 'folga') g[k].r++; });
    return Object.entries(g).filter(([, v]) => v.r).sort((a, b) => b[1].r / b[1].t - a[1].r / a[1].t || b[1].r - a[1].r).slice(0, 5); };
  const linhas = (tit, xs) => `<b class="hist-t">${tit}</b>` + (xs.length ? '<table class="m-tab">' + xs.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v.r} de ${v.t} sem folga</td></tr>`).join('') + '</table>' : '<p class="nota-in">Tudo com folga.</p>');
  $('#mOnde').innerHTML = linhas('Por ato', pior('ato')) + linhas('Por juízo', pior('juizo'));
  // erros e alertas, com causa e lição
  const erros = base.filter(x => ['perdido', 'tardio', 'fatal'].includes(x.cl)).sort((a, b) => b.vencimento.localeCompare(a.vencimento));
  $('#mErros').innerHTML = erros.length ? erros.map(x => `<div class="item m-erro" data-mp="${x.id}">
      <div class="data num">${br(x.vencimento)}<small>${ROT_C[x.cl]}</small></div>
      <div><b>${esc(x.ato)} · ${esc(x.cliente)}</b><div class="meta"><span class="num">${esc(x.processo || '')}</span><span>${esc(nomeDe(quem(x)) || '')}</span></div>
        <div class="m-ficha"><select data-mc aria-label="O que aconteceu"><option value="">O que aconteceu?</option>${CAUSAS.map(c => `<option${c === x.causa ? ' selected' : ''}>${c}</option>`).join('')}</select>
        <input data-ml type="text" maxlength="300" placeholder="O que muda para não repetir" value="${esc(x.licao || '')}"><button class="btn sec peq" type="button" data-msalva>Salvar</button></div></div></div>`).join('')
    : '<div class="vazio">Nenhum erro ou alerta no período.</div>';
  // tarefas
  const ts = est.tarefas.filter(t => (t.concluida_em || t.criado_em || '').slice(0, 10) >= desde).filter(t => !pes || t.responsavel === pes);
  const feitas = ts.filter(t => t.situacao === 'feito'), noPrazo = feitas.filter(t => !t.prazo || diaLocal(t.concluida_em || t.criado_em) <= t.prazo).length;
  const atras = est.tarefas.filter(t => (!pes || t.responsavel === pes) && t.situacao !== 'feito' && t.prazo && t.prazo < h).length;
  $('#mTarefas').innerHTML = [[feitas.length, 'tarefas concluídas'], [feitas.length ? Math.round(100 * noPrazo / feitas.length) + '%' : '–', 'concluídas dentro da data'], [atras, 'tarefas atrasadas agora'], [est.tarefas.filter(t => (!pes || t.responsavel === pes) && t.situacao === 'em revisão').length, 'em revisão agora']]
    .map(([v, t]) => `<div class="kpi"><b class="num">${v}</b><span>${t}</span></div>`).join('');
}
$('#mPer').addEventListener('change', desenhaMetricas); $('#mPessoa').addEventListener('change', desenhaMetricas);
$('#mErros').addEventListener('click', e => {
  const b = e.target.closest('[data-msalva]'); if (!b) return; const it = b.closest('[data-mp]');
  ocupado(b, async () => { const r = await sb.from('prazos').update({ causa: it.querySelector('[data-mc]').value || null, licao: it.querySelector('[data-ml]').value.trim() || null }).eq('id', Number(it.dataset.mp));
    if (r.error) return alertaTopo(traduz(r.error)); await carregar(); });
});

// intimação → tarefa decidida pelo titular: o que fazer, quem faz, para onde vai (03/12/2026)
function tarefaDaIntim(x) {
  const p = est.procs.find(q => soDig(q.numero) === soDig(x.processo)), c = p && est.clientes.find(k => k.id === p.cliente_id);
  const txt = String(x.texto || '');
  abrirTar(null, {
    titulo: '', cliente_id: c?.id || null, processo_id: p?.id || null, prioridade: 'alta', prazo: hojeISO(), intimacao_id: x.id,
    descricao: [`Intimação ${x.origem || 'DJEN'} de ${br(x.disponibilizacao)}${x.tribunal ? ' · ' + x.tribunal : ''}: ${x.tipo || 'comunicação'}.`, x.orgao && 'Órgão: ' + x.orgao, x.partes && 'Partes: ' + x.partes, txt && 'Trecho: ' + txt.slice(0, 600) + (txt.length > 600 ? '...' : '')].filter(Boolean).join('\n').slice(0, 1000),
  });
  $('#dTarTit').textContent = 'Nova tarefa da intimação';
  $('#tTitulo').placeholder = 'O que fazer (ex.: Contestar; Juntar documentos do despacho; Manifestar sobre laudo)';
  $('#tTitulo').focus();
}

// sugestão de etapa: aprovar ou recusar (o sistema presume, o usuário decide)
document.addEventListener('click', e => {
  const b = e.target.closest('[data-etapa]'); if (!b) return; e.stopPropagation();
  const p = est.procs.find(q => String(q.id) === b.dataset.id); if (!p) return;
  const reg = b.dataset.etapa === 'aprovar' ? { etapa: p.etapa_sugerida, etapa_sugerida: null } : { etapa_sugerida: null };
  ocupado(b, async () => { const r = await sb.from('processos').update(reg).eq('id', p.id); if (r.error) return alertaTopo(traduz(r.error)); await carregar(); });
}, true);

// ================= PJe Push ao vivo (07/12/2026) =================
// O e-mail "[Push]" chega ao Gmail, o Gmail avisa a função pje-push, que grava em movimentacoes;
// o site recebe a linha nova pelo Realtime em segundos. "Buscar agora" pede uma leitura imediata.
est.mov = [];
async function carregarMov() {
  const [m, e] = await Promise.all([sb.from('movimentacoes').select('*').order('recebido_em', { ascending: false }).limit(60), sb.rpc('pje_push_estado')]);
  if (m.error) console.error(m.error); est.mov = m.data || []; est.pushEstado = e.error ? null : e.data;
  desenhaMov();
}
function desenhaMov() {
  const s = est.pushEstado, info = $('#pushInfo');
  info.textContent = !s ? 'Push do PJe: estado indisponível (falta rodar o conserto no banco).'
    : !s.autorizado ? 'Push do PJe: Gmail ainda não autorizado.'
    : s.ultimo_erro ? 'Push do PJe com erro: ' + s.ultimo_erro.slice(0, 160)
    : 'Push do PJe ao vivo' + (s.ultimo_ok ? ' · última leitura do Gmail ' + dataHora(s.ultimo_ok) : '') + (s.escuta_ate ? ' · escuta até ' + dataHora(s.escuta_ate) : '');
  info.classList.toggle('push-erro', !s || !s.autorizado || !!s.ultimo_erro);
  const novas = est.mov.filter(x => Date.now() - new Date(x.recebido_em) < 864e5).length;
  $('#nPush').textContent = novas || '';
  // um cartão por processo e dia, no mesmo desenho das intimações, ligado ao cadastro
  const grupos = new Map();
  [...est.mov].sort((a, b) => String(b.movimento_em || b.recebido_em).localeCompare(String(a.movimento_em || a.recebido_em))).forEach(x => {
    const dia = diaLocal(x.movimento_em || x.recebido_em), k = (soDig(x.processo) || x.gmail_id) + dia;
    if (!grupos.has(k)) grupos.set(k, { dia, itens: [] });
    grupos.get(k).itens.push(x);
  });
  $('#listaMov').innerHTML = [...grupos.values()].slice(0, 15).map(({ dia, itens }) => {
    const x = itens[0], p = est.procs.find(q => soDig(q.numero) === soDig(x.processo)), c = p && est.clientes.find(k => k.id === p.cliente_id);
    const marca = marcaPush(x.processo, dia);
    const t = itens.map(i => i.tarefa_id && est.tarefas.find(k => k.id === i.tarefa_id)).find(Boolean) || est.tarefas.find(k => k.descricao?.startsWith(marca));
    const movs = [...new Set(itens.map(i => /\[PUSH\]/i.test(i.movimento) ? 'Atualização no processo (ver o e-mail do Push)' : i.movimento.replace(/\s*#Não preenchido#/i, '')))];
    const partes = [x.polo_ativo, x.polo_passivo].filter(v => v && v !== '-').join(' x ').replace(/&amp;/g, '&');
    return `<div class="item${itens.some(i => Date.now() - new Date(i.recebido_em) < 864e5) ? ' mov-novo' : ''}">
      <div class="data num">${br(dia)}<small>${esc(x.tribunal || 'PJe')}</small></div>
      <div><b>${tituloProc(x.processo)}</b>
        ${movs.some(m => /intima|cita[cç]|comunica[cç][aã]o eletr/i.test(m)) ? '<span class="selo v">intimação ou citação: conferir o teor</span>' : ''}
        ${movs.map(m => `<div>${esc(m)}</div>`).join('')}
        <div class="meta">${x.orgao ? `<span>${esc(x.orgao)}</span>` : ''}${partes ? `<span>${esc(partes)}</span>` : ''}</div></div>
      <div class="acoes">${sugereVinculo(x.processo, [x.polo_ativo, x.polo_passivo].filter(Boolean).join(' '))}${c ? `<button class="btn sec peq" type="button" data-mcli="${c.id}">Ver cliente</button>` : ''}${t ? `<button class="btn sec peq" type="button" data-mtar="${t.id}">Ver tarefa</button>` : `<button class="btn sec peq" type="button" data-mnova="${x.id}">Criar tarefa</button>`}</div>
    </div>`;
  }).join('') || '<div class="vazio">Nenhum movimento recebido pelo Push ainda.</div>';
}
const marcaPush = (processo, dia) => `PJe Push de ${br(dia)}, processo ${processo || 'sem número'}:`;
function tarefaDoPush(x) {
  const p = est.procs.find(q => soDig(q.numero) === soDig(x.processo)), c = p && est.clientes.find(k => k.id === p.cliente_id);
  const dia = diaLocal(x.movimento_em || x.recebido_em);
  const movs = est.mov.filter(m => soDig(m.processo) === soDig(x.processo) && diaLocal(m.movimento_em || m.recebido_em) === dia).map(m => m.movimento);
  abrirTar(null, {
    titulo: '', cliente_id: c?.id || null, processo_id: p?.id || null, prioridade: 'alta', prazo: hojeISO(),
    descricao: [marcaPush(x.processo, dia), ...new Set(movs), x.orgao && 'Órgão: ' + x.orgao].filter(Boolean).join('\n').slice(0, 1000),
  });
  $('#dTarTit').textContent = 'Nova tarefa da movimentação';
  $('#tTitulo').placeholder = 'O que fazer (ex.: Ler a decisão; Manifestar; Avisar o cliente)';
  $('#tTitulo').focus();
}
// abas da tela de intimações: o que foi publicado conta prazo, o Push só avisa
$('#abasInt').addEventListener('click', e => {
  const b = e.target.closest('[data-aba-int]'); if (!b) return;
  const push = b.dataset.abaInt === 'push';
  $$('#abasInt [data-aba-int]').forEach(k => k.setAttribute('aria-pressed', k === b));
  $('#abaPub').hidden = push; $('#abaPush').hidden = !push; $('#buscarDjen').hidden = push;
});
$('#listaMov').addEventListener('click', e => {
  const n = e.target.closest('[data-mnova]');
  if (n) return tarefaDoPush(est.mov.find(m => String(m.id) === n.dataset.mnova));
  const t = e.target.closest('[data-mtar]');
  if (t) return abrirDetalheTar(est.tarefas.find(k => k.id === Number(t.dataset.mtar)));
  const b = e.target.closest('[data-mcli]'); if (!b) return;
  const c = est.clientes.find(k => k.id === Number(b.dataset.mcli)); aba('clientes');
  est.buscaC = c.nome; $('#cliBusca').value = c.nome; desenhaClientes();
  const el = document.querySelector(`[data-cli="${c.id}"]`); if (el) { el.open = true; el.scrollIntoView({ block: 'start' }); }
});
let aoVivo = null;
function ouvirAoVivo() {
  if (aoVivo) return;
  aoVivo = sb.channel('painel-ao-vivo')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'movimentacoes' }, async ({ new: x }) => {
      alertaTopo('PJe Push: ' + x.movimento + (x.processo ? ' · ' + x.processo : ''));
      await carregar();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notificacoes' }, () => carregarNotif())
    .subscribe();
}
$('#pushBuscar').addEventListener('click', e => ocupado(e.currentTarget, async () => {
  const r = await sb.rpc('pje_push_buscar');
  if (r.error) return alertaTopo('Push: ' + r.error.message);
  alertaTopo(r.data === 0 ? 'Push: uma busca acabou de ser feita; aguarde alguns segundos.' : 'Push: lendo o Gmail agora. Os movimentos novos aparecem aqui sozinhos.');
  setTimeout(carregarMov, 12000);
}));

// ================= relatório de andamento (10/12/2026) =================
// Texto editável: "para mim" traz prazos e tarefas; "para o cliente" leva só andamento e audiências.
const dRel = document.createElement('dialog');
dRel.id = 'dRel';
dRel.innerHTML = `<div class="rel">
  <h3>Relatório de andamento</h3>
  <div class="rel-op">
    <label>Cliente<select id="rCli"></select></label>
    <label>Período<select id="rDias"><option value="7">7 dias</option><option value="15">15 dias</option><option value="30">30 dias</option><option value="90">90 dias</option><option value="0" selected>Todo o histórico</option></select></label>
    <label>Para quem<select id="rPara"><option value="eu">Para mim (interno)</option><option value="cliente">Para o cliente</option></select></label>
  </div>
  <p class="nota-in">Traz só o que chegou ao painel pelo DJEN e pelo Push. O interno é o histórico fixo, sem edição. O do cliente pode ser ajustado; confira no tribunal antes de enviar.</p>
  <textarea id="rTexto" rows="18" aria-label="Texto do relatório"></textarea>
  <div class="rel-pe"><button class="btn sec" type="button" id="rFechar">Fechar</button><button class="btn sec" type="button" id="rCopiar">Copiar texto</button><button class="btn pri" type="button" id="rPdf">Salvar em PDF</button></div>
</div>`;
const folha = document.createElement('div');
folha.id = 'impressao';
document.body.append(dRel, folha);

function textoRelatorio(movs, cli, dias, para) {
  const h = hojeISO(), desde = dias ? somaDias(h, -dias) : '2000-01-01', doCliente = para === 'cliente';
  const periodo = dias ? `últimos ${dias} dias` : 'todo o histórico';
  const c = cli ? est.clientes.find(k => k.id === cli) : null;
  const procs = c ? est.procs.filter(p => p.cliente_id === c.id) : est.procs;
  const nums = new Set(procs.map(p => soDig(p.numero)).filter(Boolean));
  const meu = x => !c || (soDig(x.processo) && nums.has(soDig(x.processo))) || x.cliente === c.nome;
  const donoDe = n => { const p = est.procs.find(q => soDig(q.numero) === soDig(n)); return p && est.clientes.find(k => k.id === p.cliente_id); };

  // acontecimentos do período, por processo
  const por = new Map();
  const poe = (processo, dia, texto) => {
    const k = soDig(processo) || 'sem';
    if (!por.has(k)) por.set(k, { processo, ev: new Map() });
    por.get(k).ev.set(dia + texto, { dia, texto });
  };
  movs.filter(meu).forEach(x => poe(x.processo, diaLocal(x.movimento_em || x.recebido_em),
    /\[PUSH\]/i.test(x.movimento) ? 'Atualização no processo' : x.movimento.replace(/\s*#Não preenchido#/i, '')));
  relIntim.filter(x => x.disponibilizacao >= desde && meu(x)).forEach(x => poe(x.processo, x.disponibilizacao,
    `Publicação no diário: ${x.tipo || 'comunicação'}${doCliente || x.situacao !== 'a analisar' ? '' : ' (a analisar)'}`));
  // atos do escritório: só no interno
  if (!doCliente) {
    const dentro = ts => ts && diaLocal(ts) >= desde;
    const feito = (quem, obs) => (quem ? ` (${quem})` : '') + (obs ? `: ${obs}` : '');
    est.prazos.filter(x => dentro(x.cumprido_em) && meu(x)).forEach(x => poe(x.processo, diaLocal(x.cumprido_em),
      `Prazo cumprido: ${x.ato}${feito(x.cumprido_por_nome, x.cumprimento_comentario)}`));
    est.tarefas.filter(t => t.situacao === 'feito' && dentro(t.concluida_em) && (!c || t.cliente_id === c.id)).forEach(t =>
      poe(est.procs.find(p => p.id === t.processo_id)?.numero, diaLocal(t.concluida_em),
        `Tarefa concluída: ${t.titulo}${feito(t.concluida_por_nome, t.conclusao_comentario)}`));
    est.aud.filter(x => diaLocal(x.quando) >= desde && diaLocal(x.quando) < h && meu(x)).forEach(x => poe(x.processo, diaLocal(x.quando), 'Audiência: ' + x.tipo));
  }
  const eventos = g => [...g.ev.values()].sort((a, b) => b.dia.localeCompare(a.dia)).map(e => `  ${br(e.dia)}  ${e.texto}`);

  const aud = est.aud.filter(x => diaLocal(x.quando) >= h && meu(x));
  const linhasAud = aud.map(x => `  ${dataHora(x.quando)}  ${x.tipo}${c ? '' : ' · ' + x.cliente}${x.processo ? ' · ' + x.processo : ''}${x.formato ? ' · ' + x.formato : ''}`);
  const L = [];

  if (doCliente) {
    L.push('ANDAMENTO DO SEU PROCESSO', c.nome_completo || c.nome, `Posição em ${br(h)}, ${periodo}`, '');
    procs.forEach(p => {
      L.push(`Processo ${emPreparo(p) ? 'ainda não distribuído' : p.numero}`);
      [p.natureza && 'Assunto: ' + p.natureza, p.juizo && 'Onde tramita: ' + p.juizo, p.parte_contraria && 'Parte contrária: ' + p.parte_contraria, p.etapa && 'Etapa atual: ' + p.etapa].filter(Boolean).forEach(v => L.push(v));
      const g = soDig(p.numero) && por.get(soDig(p.numero));
      L.push(...(g ? ['Movimentações:', ...eventos(g)] : ['Sem novidade registrada neste período.']), '');
    });
    if (!procs.length) L.push('Nenhum processo cadastrado.', '');
    if (linhasAud.length) L.push('Próximas audiências:', ...linhasAud, '');
    L.push('Qualquer dúvida, estamos à disposição.', 'Santos Freitas Advocacia e Consultoria');
    return L.join('\n');
  }

  const abertos = est.prazos.filter(x => !x.cumprido_em && meu(x)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const tars = est.tarefas.filter(t => t.situacao !== 'feito' && (!c || t.cliente_id === c.id));
  const atrasadas = tars.filter(t => t.prazo && t.prazo < h);
  const analisar = est.intim.filter(x => x.situacao === 'a analisar' && meu(x));
  L.push('RELATÓRIO INTERNO', c ? c.nome : 'Escritório inteiro', `Posição em ${br(h)}, ${periodo}`, '',
    'RESUMO',
    `  Prazos em aberto: ${abertos.length} (vencidos: ${abertos.filter(x => x.vencimento < h).length})`,
    `  Publicações a analisar: ${analisar.length}`,
    `  Audiências marcadas: ${aud.length}`,
    `  Tarefas em aberto: ${tars.length} (atrasadas: ${atrasadas.length})`,
    `  Processos no histórico: ${por.size}`, '');
  if (abertos.length) L.push('PRAZOS EM ABERTO', ...abertos.map(x => `  ${br(x.vencimento)}${x.vencimento < h ? ' VENCIDO' : ''}  ${x.ato} · ${x.cliente}${x.processo ? ' · ' + x.processo : ''}`), '');
  if (linhasAud.length) L.push('AUDIÊNCIAS', ...linhasAud, '');
  if (atrasadas.length) L.push('TAREFAS ATRASADAS', ...atrasadas.sort((a, b) => a.prazo.localeCompare(b.prazo)).map(t => `  ${br(t.prazo)}  ${t.titulo}`), '');
  L.push('HISTÓRICO POR PROCESSO');
  [...por.values()].forEach(g => {
    const d = donoDe(g.processo);
    L.push(`${d ? d.nome : g.processo ? 'Processo não cadastrado' : 'Sem processo vinculado'}${g.processo ? ' · ' + g.processo : ''}`, ...eventos(g), '');
  });
  if (!por.size) L.push('  Nada registrado no período.');
  return L.join('\n');
}

let relMovs = [], relIntim = [];
function montaRelatorio() {
  const cli = Number($('#rCli').value) || null;
  if ($('#rPara').value === 'cliente' && !cli) { $('#rTexto').value = 'Escolha o cliente para gerar o relatório dele.'; return; }
  $('#rTexto').readOnly = $('#rPara').value === 'eu';
  $('#rTexto').value = textoRelatorio(relMovs, cli, Number($('#rDias').value), $('#rPara').value);
  $('#rTexto').setSelectionRange(0, 0); $('#rTexto').scrollTop = 0;
}
async function carregaRelatorio() {
  $('#rTexto').value = 'Montando...';
  const dias = Number($('#rDias').value), desde = dias ? somaDias(hojeISO(), -dias) : '2000-01-01';
  const r = await sb.from('movimentacoes').select('*').gte('movimento_em', desde).order('movimento_em', { ascending: false }).limit(1000);
  if (r.error) { $('#rTexto').value = 'Não consegui ler as movimentações: ' + traduz(r.error); return; }
  const i = await sb.from('intimacoes').select('*').is('apagado_em', null).gte('disponibilizacao', desde).limit(1000);
  relMovs = r.data || []; relIntim = i.data || est.intim;
  montaRelatorio();
}
function abrirRelatorio() {
  $('#rCli').innerHTML = '<option value="">Todos (escritório)</option>' + est.clientes.map(k => `<option value="${k.id}">${esc(k.nome)}</option>`).join('');
  $('#rPara').value = 'eu';
  dRel.showModal();
  carregaRelatorio();
}
['#buscaGeral', '#cliBusca'].forEach(s => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn sec'; b.textContent = 'Relatório';
  b.addEventListener('click', abrirRelatorio);
  $(s).parentElement.append(b);
});
$('#rDias').addEventListener('change', carregaRelatorio);
$('#rCli').addEventListener('change', montaRelatorio);
$('#rPara').addEventListener('change', montaRelatorio);
$('#rFechar').addEventListener('click', () => dRel.close());
$('#rCopiar').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#rTexto').value); alertaTopo('Relatório copiado.'); }
  catch { $('#rTexto').select(); }
});
$('#rPdf').addEventListener('click', () => {
  const titulo = document.title, c = est.clientes.find(k => k.id === Number($('#rCli').value));
  folha.textContent = $('#rTexto').value;
  document.title = `Andamento ${c ? c.nome : 'escritório'} ${hojeISO()}`;
  document.body.classList.add('imprimindo');
  dRel.close();
  window.addEventListener('afterprint', () => { document.body.classList.remove('imprimindo'); document.title = titulo; dRel.showModal(); }, { once: true });
  window.print();
});

// ================= demanda inicial e protocolo (10/12/2026) =================
const dProt = document.createElement('dialog');
dProt.id = 'dProt';
dProt.innerHTML = `<form class="rel" id="fProt">
  <h3 id="protTit">Registrar protocolo</h3>
  <label>Número do processo<input id="gNum" type="text" required maxlength="25" placeholder="0000000-00.0000.0.00.0000"></label>
  <div class="rel-op">
    <label>Data do protocolo<input id="gData" type="date" required></label>
    <label>Sistema<select id="gSis"><option>PJe</option><option>PROJUDI</option><option>eproc</option><option>Outro</option></select></label>
  </div>
  <label>Vara ou juízo<input id="gJuizo" type="text" maxlength="200"></label>
  <p class="nota-in">O número entra no mesmo cadastro da demanda: tarefas e histórico vão junto.</p>
  <p class="erro" data-erro></p>
  <div class="rel-pe"><button class="btn sec" type="button" id="gFechar">Cancelar</button><button class="btn pri" type="submit">Registrar</button></div>
</form>`;
document.body.append(dProt);
let protProc = null;
function abrirProtocolo(p, numero = '') {
  const c = est.clientes.find(k => k.id === p.cliente_id), f = $('#fProt');
  protProc = p; f.reset(); erro(f, '');
  $('#protTit').textContent = `Registrar protocolo · ${c?.nome || ''} (${p.numero})`;
  $('#gNum').value = numero; $('#gData').value = hojeISO(); $('#gJuizo').value = p.juizo || '';
  dProt.showModal();
}
$('#gFechar').addEventListener('click', () => dProt.close());
$('#fProt').addEventListener('submit', e => {
  e.preventDefault(); const f = e.currentTarget;
  ocupado(f.querySelector('[type=submit]'), async () => {
    const d = soDig($('#gNum').value);
    if (d.length !== 20) return erro(f, 'Digite o número completo do processo (20 dígitos).');
    const numero = d.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/, '$1-$2.$3.$4.$5.$6');
    const sistema = $('#gSis').value, c = est.clientes.find(k => k.id === protProc.cliente_id);
    const r = await sb.from('processos').update({ numero, juizo: $('#gJuizo').value.trim() || null, etapa: 'Conhecimento', protocolado_em: $('#gData').value, sistema }).eq('id', protProc.id);
    if (r.error) return erro(f, /duplicate|unique/i.test(r.error.message) ? 'Este número já está cadastrado.' : r.error);
    const tarefa = titulo => ({ titulo, cliente_id: protProc.cliente_id, processo_id: protProc.id, prazo: hojeISO(), prioridade: 'alta', situacao: 'a fazer', responsavel: est.perfil.id,
      descricao: `Protocolo de ${br($('#gData').value)} no ${sistema}. Demanda ${protProc.codigo || protProc.numero}.` });
    const novas = [tarefa(`Avisar o cliente do protocolo: ${c?.nome || ''} (${numero})`)];
    if (sistema === 'PJe') novas.push(tarefa(`Cadastrar no Push do PJe: ${numero}`));
    const t = await sb.from('tarefas').insert(novas);
    dProt.close();
    if (t.error) alertaTopo('Protocolo registrado, mas as tarefas não foram criadas: ' + traduz(t.error));
    else alertaTopo('Protocolo registrado.');
    await carregar();
  });
});

// número desconhecido com o nome de quem tem demanda aberta: o painel sugere, a pessoa decide
const emPreparo = p => /^(D-\d+\/\d+|a distribuir)/i.test(p.numero || '');
function sugereVinculo(numero, partes) {
  if (soDig(numero).length !== 20 || !partes || est.procs.some(p => soDig(p.numero) === soDig(numero))) return '';
  const alvo = sem(partes);
  const bate = n => { const t = sem(n || '').split(/\s+/).filter(x => x.length > 2); return t.length >= 2 && t.every(x => alvo.includes(x)); };
  const p = est.procs.filter(emPreparo).find(q => { const c = est.clientes.find(k => k.id === q.cliente_id); return c && (bate(c.nome) || bate(c.nome_completo)); });
  if (!p) return '';
  const c = est.clientes.find(k => k.id === p.cliente_id);
  return `<button class="btn pri peq" type="button" data-vinc="${p.id}" data-num="${esc(numero)}">É de ${esc(c.nome)}? Registrar protocolo</button>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-vinc]'); if (!b) return;
  const p = est.procs.find(q => String(q.id) === b.dataset.vinc); if (p) abrirProtocolo(p, b.dataset.num);
});
