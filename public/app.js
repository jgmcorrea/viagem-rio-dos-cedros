'use strict';

// ---------- Estado ----------
const S = {
  aba: 'cardapio',
  eu: localStorage.getItem('vg_eu') || '',
  d: null, // dados vindos da API
  filtroMeus: false,
  filtroFalta: false,
  levarMeu: false,
  levarFalta: false,
};

const TIPOS = { cafe: 'Café da manhã', almoco: 'Almoço', lanche: 'Café da tarde', jantar: 'Jantar', ceia: 'Ceia de Réveillon' };
const ICONES = { cafe: '☕', almoco: '🍽️', lanche: '🍰', jantar: '🌙', ceia: '🎆' };
const STATUS = { a_comprar: 'A comprar', comprado: 'Comprado', levo_de_casa: 'Levo de casa' };
const UNIDADES = ['un', 'kg', 'g', 'L', 'ml', 'xícara', 'colher de sopa', 'colher de chá', 'pacote', 'caixa', 'lata', 'garrafa', 'dúzia', 'maço', 'pote', 'saco', 'peça'];

// Nome da unidade por extenso, no singular e no plural
const UN_EXTENSO = {
  un: ['unidade', 'unidades'], L: ['litro', 'litros'], 'xícara': ['xícara', 'xícaras'],
  'colher de sopa': ['colher de sopa', 'colheres de sopa'], 'colher de chá': ['colher de chá', 'colheres de chá'],
  pacote: ['pacote', 'pacotes'], caixa: ['caixa', 'caixas'], lata: ['lata', 'latas'], garrafa: ['garrafa', 'garrafas'],
  'dúzia': ['dúzia', 'dúzias'], 'maço': ['maço', 'maços'], pote: ['pote', 'potes'], saco: ['saco', 'sacos'], 'peça': ['peça', 'peças'],
};
function fmtUn(unidade, qtd) {
  const e = UN_EXTENSO[unidade];
  return e ? e[Number(qtd) > 1 ? 1 : 0] : unidade;
}
function fmtQtdUn(qtd, unidade) {
  return `${fmtQtd(qtd)} ${fmtUn(unidade, qtd)}`;
}

// Jeitos de escrever cada unidade no campo de texto (sem acento, minúsculas)
const APELIDOS_UN = {};
[
  ['un', 'u', 'un', 'und', 'unid', 'unidade', 'unidades'],
  ['kg', 'kg', 'kgs', 'k', 'quilo', 'quilos', 'kilo', 'kilos'],
  ['g', 'g', 'gr', 'grs', 'grama', 'gramas'],
  ['L', 'l', 'lt', 'lts', 'litro', 'litros'],
  ['ml', 'ml', 'mls', 'mililitro', 'mililitros'],
  ['xícara', 'x', 'xc', 'xic', 'xicara', 'xicaras', 'xicr'],
  ['colher de sopa', 'cs', 'csp', 'csopa', 'colher de sopa', 'colheres de sopa', 'colher sopa', 'colheres sopa', 'c sopa', 'col sopa'],
  ['colher de chá', 'cc', 'cch', 'ccha', 'colher de cha', 'colheres de cha', 'colher cha', 'colheres cha', 'c cha', 'col cha'],
  ['pacote', 'pct', 'pcts', 'pac', 'pacote', 'pacotes'],
  ['caixa', 'cx', 'cxs', 'caixa', 'caixas'],
  ['lata', 'lata', 'latas'],
  ['garrafa', 'gf', 'garrafa', 'garrafas'],
  ['dúzia', 'dz', 'duzia', 'duzias'],
  ['maço', 'mc', 'maco', 'macos'],
  ['pote', 'pt', 'pote', 'potes'],
  ['saco', 'sc', 'saco', 'sacos'],
  ['peça', 'pc', 'pcs', 'peca', 'pecas'],
].forEach(([u, ...apelidos]) => apelidos.forEach((a) => (APELIDOS_UN[a] = u)));

function semAcento(t) {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
function chaveUn(t) {
  return semAcento(t.toLowerCase()).replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
}
function numero(t) {
  t = t.trim();
  let m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = t.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) / Number(m[2]);
  return Number(t.replace(',', '.'));
}

// "arroz 3 x" -> { nome: 'Arroz', quantidade: 3, unidade: 'xícara' }
function lerLinhaIngrediente(texto) {
  const t = texto.replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const m = t.match(/\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?/);
  let nome = t;
  let quantidade = null;
  let resto = '';
  if (m) {
    quantidade = numero(m[0]);
    const antes = t.slice(0, m.index).trim();
    const depois = t.slice(m.index + m[0].length).trim();
    if (antes) {
      nome = antes;
      resto = depois;
    } else {
      // Quantidade primeiro: "3 x arroz", "2 kg de picanha"
      const palavras = depois.split(' ');
      let achou = 0;
      for (let n = Math.min(3, palavras.length); n >= 1 && !achou; n--) {
        if (APELIDOS_UN[chaveUn(palavras.slice(0, n).join(' '))]) achou = n;
      }
      resto = palavras.slice(0, achou).join(' ');
      nome = palavras.slice(achou).join(' ').replace(/^(de|do|da)\s+/i, '');
    }
  }
  let unidade = 'un';
  let unidadeNova = false;
  if (resto) {
    const u = APELIDOS_UN[chaveUn(resto)];
    if (u) unidade = u;
    else {
      unidade = resto.slice(0, 20);
      unidadeNova = true;
    }
  }
  nome = nome.replace(/[-:–]+$/, '').trim();
  if (!nome) return null;
  nome = nome.charAt(0).toUpperCase() + nome.slice(1);
  return { nome_item: nome.slice(0, 80), quantidade, unidade, unidadeNova };
}
function lerVariosIngredientes(texto) {
  return texto
    .split(/[;\n]/)
    .map(lerLinhaIngrediente)
    .filter(Boolean);
}

const $ = (sel, el = document) => el.querySelector(sel);
const app = $('#app');
const modal = $('#modal');

// ---------- Utilidades ----------
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function linkify(texto) {
  return esc(texto).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
}
function fmtQtd(n) {
  const v = Number(n);
  return Number.isInteger(v) ? String(v) : v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}
function fmtData(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  const sem = dt.toLocaleDateString('pt-BR', { weekday: 'long' });
  return { dia: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`, semana: sem.charAt(0).toUpperCase() + sem.slice(1) };
}
function quando(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function alterado(o) {
  return o && o.alterado_por ? `<span class="meta">alterado por ${esc(o.alterado_por)} · ${esc(quando(o.alterado_em))}</span>` : '';
}
function aviso(msg) {
  const el = $('#aviso');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => (el.hidden = true), 2500);
}
function pessoa(id) {
  return S.d.pessoas.find((p) => p.id === id);
}

// ---------- API ----------
async function api(caminho, metodo = 'GET', corpo) {
  const r = await fetch('/api/' + caminho, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', 'X-Pessoa': encodeURIComponent(S.eu || '') },
    body: corpo ? JSON.stringify(corpo) : undefined,
    credentials: 'same-origin',
  });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== 'entrar') {
    telaEntrar();
    throw new Error('sem sessão');
  }
  if (!r.ok) {
    aviso(dados.erro || 'Não deu certo. Tente de novo.');
    throw new Error(dados.erro || r.status);
  }
  return dados;
}

async function recarregar() {
  S.d = await api('dados');
  render();
}

async function salvar(caminho, metodo, corpo, msg) {
  await api(caminho, metodo, corpo);
  await recarregar();
  if (msg) aviso(msg);
}

// ---------- Entrada ----------
function telaEntrar(erro = '') {
  $('#abas').hidden = true;
  $('#btn-eu').hidden = true;
  app.innerHTML = `
    <form class="cartao entrar" id="f-entrar">
      <h2>Entrar</h2>
      <p class="meta">Use a senha que foi combinada no grupo.</p>
      <label for="senha">Senha do grupo</label>
      <input id="senha" type="password" autocomplete="current-password" required>
      ${erro ? `<p class="erro">${esc(erro)}</p>` : ''}
      <div class="linha-botoes"><button class="btn" type="submit">Entrar</button></div>
    </form>`;
  $('#f-entrar').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('entrar', 'POST', { senha: $('#senha').value });
      iniciar();
    } catch (err) {
      telaEntrar('Senha errada. Confira com o grupo.');
    }
  };
}

function telaQuemSou() {
  $('#abas').hidden = true;
  const casais = agrupar(S.d.pessoas, (p) => p.casal);
  app.innerHTML = `
    <div class="cartao entrar">
      <h2>Quem é você?</h2>
      <p class="meta">Seu nome aparece nas mudanças que você fizer. Só pedimos uma vez neste celular.</p>
      <div class="pessoas-lista">
        ${Object.entries(casais)
          .map(([, ps]) => ps.map((p) => `<button class="btn sec" data-nome="${esc(p.nome)}">${esc(p.nome)}</button>`).join(''))
          .join('')}
      </div>
    </div>`;
  app.querySelectorAll('[data-nome]').forEach((b) => {
    b.onclick = () => {
      S.eu = b.dataset.nome;
      localStorage.setItem('vg_eu', S.eu);
      render();
    };
  });
}

async function iniciar() {
  try {
    S.d = await api('dados');
  } catch {
    return;
  }
  render();
}

// ---------- Render ----------
function render() {
  if (!S.d) return;
  if (!S.eu || !S.d.pessoas.some((p) => p.nome === S.eu)) return telaQuemSou();
  $('#abas').hidden = false;
  const eu = $('#btn-eu');
  eu.hidden = false;
  eu.textContent = '👤 ' + S.eu;
  document.querySelectorAll('#abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === S.aba));
  ({ cardapio: renderCardapio, compras: renderCompras, levar: renderLevar, casa: renderCasa, pessoas: renderPessoas })[S.aba]();
}

function agrupar(lista, chave) {
  return lista.reduce((acc, x) => ((acc[chave(x)] ||= []).push(x), acc), {});
}

// ----- Cardápio -----
function renderCardapio() {
  const porDia = agrupar(S.d.refeicoes, (r) => r.data);
  const dias = Object.keys(porDia).sort();
  const atalhos = dias.length > 1
    ? `<nav class="atalhos-dias">${dias
        .map((dia, i) => `<a href="#dia-${esc(dia)}" class="cor-dia-${i % 7}">${esc(fmtData(dia).dia)}</a>`)
        .join('')}</nav>`
    : '';
  const dica = dias.length
    ? '<p class="meta dica-arrastar">Para mudar uma refeição de horário, segure o ⠿ e arraste até outra refeição.</p>'
    : '';
  app.innerHTML =
    dica +
    atalhos +
    (dias
      .map((dia, i) => {
        const f = fmtData(dia);
        const refs = porDia[dia].sort((a, b) => a.ordem - b.ordem);
        return `<section class="cartao dia cor-dia-${i % 7}" id="dia-${esc(dia)}">
          <div class="dia-titulo"><h2>${esc(f.semana)}</h2><small>${esc(f.dia)}</small></div>
          ${refs.map(renderRefeicao).join('')}
          <div class="linha-botoes"><button class="btn link" data-nova-ref="${esc(dia)}">+ refeição neste dia</button></div>
        </section>`;
      })
      .join('') || '<p class="vazio">Nenhuma refeição cadastrada.</p>');

  app.querySelectorAll('[data-ref]').forEach((b) => (b.onclick = () => modalRefeicao(b.dataset.ref)));
  app.querySelectorAll('[data-novo-prato]').forEach((b) => (b.onclick = () => novoPrato(b.dataset.novoPrato)));
  app.querySelectorAll('[data-prato]').forEach((li) => (li.onclick = () => modalPrato(li.dataset.prato)));
  app.querySelectorAll('[data-nova-ref]').forEach((b) => (b.onclick = () => novaRefeicao(b.dataset.novaRef)));
  app.querySelectorAll('[data-alca]').forEach((h) => h.addEventListener('pointerdown', iniciarArraste));
}

// Observações do prato: cada parte separada por ";" (ou Enter) vira uma linha
function linhasObs(texto) {
  return String(texto || '')
    .split(/[;\n]/)
    .map((t) => t.trim())
    .filter(Boolean);
}
function listaObs(texto) {
  const linhas = linhasObs(texto);
  return linhas.length
    ? `<ul class="obs-lista">${linhas.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`
    : '';
}

// ----- Mover refeição de horário (arrastando ou pelo "Mover para") -----
function nomeRefeicao(r) {
  return `${TIPOS[r.tipo] || r.tipo} de ${fmtData(r.data).dia}`;
}
function confirmar(titulo, texto, ok) {
  return new Promise((resolve) => {
    abrirModal(`
      <h2>${esc(titulo)}</h2>
      <p>${esc(texto)}</p>
      <div class="linha-botoes">
        <button class="btn" id="cf-ok">${esc(ok)}</button>
        <button class="btn sec" id="cf-x">Cancelar</button>
      </div>`);
    $('#cf-ok').onclick = () => (fecharModal(), resolve(true));
    $('#cf-x').onclick = () => (fecharModal(), resolve(false));
  });
}
async function pedirMover(origemId, destinoId) {
  const a = S.d.refeicoes.find((x) => x.id === origemId);
  const b = S.d.refeicoes.find((x) => x.id === destinoId);
  if (!a || !b || a.id === b.id) return;
  const temB = S.d.pratos.some((p) => p.refeicao_id === b.id);
  const ok = temB
    ? await confirmar(
        'Trocar de horário?',
        `O ${nomeRefeicao(b)} já tem pratos. As duas refeições trocam de lugar: o que está no ${nomeRefeicao(a)} vai para o ${nomeRefeicao(b)}, e vice-versa. Quem cozinha e as observações vão junto.`,
        'Trocar'
      )
    : await confirmar(
        'Mudar de horário?',
        `Os pratos do ${nomeRefeicao(a)} vão para o ${nomeRefeicao(b)}. Quem cozinha e as observações vão junto.`,
        'Mover'
      );
  if (!ok) return;
  await salvar('mover', 'POST', { origem: a.id, destino: b.id }, temB ? 'Refeições trocadas' : 'Refeição movida');
}

let arraste = null;
function iniciarArraste(e) {
  if (e.button > 0) return;
  e.preventDefault();
  const el = e.currentTarget.closest('.refeicao');
  const caixa = el.getBoundingClientRect();
  const fantasma = el.cloneNode(true);
  fantasma.classList.add('fantasma');
  fantasma.style.width = caixa.width + 'px';
  document.body.appendChild(fantasma);
  el.classList.add('arrastando');
  arraste = { id: el.dataset.refId, el, fantasma, dx: e.clientX - caixa.left, dy: e.clientY - caixa.top, x: e.clientX, y: e.clientY, alvo: null };
  posicionarFantasma();
  window.addEventListener('pointermove', moverArraste, { passive: false });
  window.addEventListener('pointerup', soltarArraste);
  window.addEventListener('pointercancel', cancelarArraste);
  requestAnimationFrame(rolarArraste);
}
function posicionarFantasma() {
  const a = arraste;
  a.fantasma.style.left = a.x - a.dx + 'px';
  a.fantasma.style.top = a.y - a.dy + 'px';
  const sob = document.elementFromPoint(a.x, a.y)?.closest('.refeicao[data-ref-id]');
  const alvo = sob && sob !== a.el ? sob : null;
  if (alvo !== a.alvo) {
    a.alvo?.classList.remove('alvo');
    alvo?.classList.add('alvo');
    a.alvo = alvo;
  }
}
function moverArraste(e) {
  if (!arraste) return;
  e.preventDefault();
  arraste.x = e.clientX;
  arraste.y = e.clientY;
  posicionarFantasma();
}
// Rola a página sozinha quando o dedo chega perto da borda de cima ou de baixo
function rolarArraste() {
  if (!arraste) return;
  const borda = 90;
  const v = arraste.y < borda ? -14 : arraste.y > innerHeight - borda - 60 ? 14 : 0;
  if (v) {
    window.scrollBy(0, v);
    posicionarFantasma();
  }
  requestAnimationFrame(rolarArraste);
}
function terminarArraste() {
  const a = arraste;
  arraste = null;
  window.removeEventListener('pointermove', moverArraste);
  window.removeEventListener('pointerup', soltarArraste);
  window.removeEventListener('pointercancel', cancelarArraste);
  a.fantasma.remove();
  a.el.classList.remove('arrastando');
  a.alvo?.classList.remove('alvo');
  return a;
}
function soltarArraste() {
  if (!arraste) return;
  const a = terminarArraste();
  if (a.alvo) pedirMover(a.id, a.alvo.dataset.refId);
}
function cancelarArraste() {
  if (arraste) terminarArraste();
}
function blocoMover(r) {
  const outras = S.d.refeicoes.filter((x) => x.id !== r.id).sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem);
  if (!outras.length) return '';
  const porDia = agrupar(outras, (x) => x.data);
  return `<h3 style="margin-top:16px">Mudar de horário</h3>
    <p class="meta">Leva os pratos, quem cozinha e as observações para outra refeição. Se ela já tiver pratos, as duas trocam de lugar.</p>
    <select id="mv-destino">
      <option value="">Escolha a refeição</option>
      ${Object.keys(porDia)
        .sort()
        .map((dia) => {
          const f = fmtData(dia);
          return `<optgroup label="${esc(f.semana)} ${esc(f.dia)}">${porDia[dia]
            .map((x) => {
              const n = S.d.pratos.filter((p) => p.refeicao_id === x.id).length;
              return `<option value="${x.id}">${esc(TIPOS[x.tipo] || x.tipo)}${n ? ` (${n} ${n === 1 ? 'prato' : 'pratos'})` : ''}</option>`;
            })
            .join('')}</optgroup>`;
        })
        .join('')}
    </select>
    <div class="linha-botoes"><button class="btn" id="mv-ok">Mover</button></div>`;
}

function renderRefeicao(r) {
  const pratos = S.d.pratos.filter((p) => p.refeicao_id === r.id);
  const coz = (r.cozinheiros || []).map((id) => pessoa(id)?.nome).filter(Boolean);
  return `<div class="refeicao ref-${esc(r.tipo)}" data-ref-id="${r.id}">
    <div class="refeicao-topo">
      <span class="tipo"><button class="alca" data-alca="${r.id}" aria-label="Arrastar para outro horário" title="Arrastar para outro horário">⠿</button>${ICONES[r.tipo] || ''} ${esc(TIPOS[r.tipo] || r.tipo)}</span>
      <button class="btn link peq" data-ref="${r.id}">editar</button>
    </div>
    ${coz.length ? `<div class="meta">Cozinha: ${esc(coz.join(', '))}</div>` : ''}
    ${r.observacoes ? `<div class="meta">${esc(r.observacoes)}</div>` : ''}
    <ul class="pratos">
      ${
        pratos
          .map((p) => {
            const n = S.d.ingredientes.filter((g) => g.prato_id === p.id).length;
            return `<li data-prato="${p.id}"><span>${esc(p.nome)}</span><span class="meta">${n} ${n === 1 ? 'item' : 'itens'}</span></li>`;
          })
          .join('') || '<li class="vazio" style="background:none;cursor:default;padding-left:0">Nada definido ainda</li>'
      }
    </ul>
    <button class="btn link peq" data-novo-prato="${r.id}">+ prato</button>
    ${pratos.length ? `<button class="btn link peq" data-ref="${r.id}">copiar para outros dias</button>` : ''}
  </div>`;
}

function abrirModal(html) {
  $('#modal-corpo').innerHTML = html;
  if (!modal.open) modal.showModal();
}
function fecharModal() {
  if (modal.open) modal.close();
}
modal.addEventListener('click', (e) => {
  if (e.target === modal) fecharModal();
});

function novaRefeicao(dia) {
  abrirModal(`
    <h2>Nova refeição · ${esc(fmtData(dia).dia)}</h2>
    <label>Tipo</label>
    <select id="nr-tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
    <div class="linha-botoes">
      <button class="btn" id="nr-ok">Criar</button>
      <button class="btn sec" id="nr-x">Cancelar</button>
    </div>`);
  $('#nr-x').onclick = fecharModal;
  $('#nr-ok').onclick = async () => {
    const tipo = $('#nr-tipo').value;
    const ordem = { cafe: 1, almoco: 2, lanche: 3, jantar: 4, ceia: 5 }[tipo];
    fecharModal();
    await salvar('refeicoes', 'POST', { data: dia, tipo, ordem }, 'Refeição criada');
  };
}

function modalRefeicao(id) {
  const r = S.d.refeicoes.find((x) => x.id === id);
  const f = fmtData(r.data);
  abrirModal(`
    <h2>${esc(TIPOS[r.tipo])} · ${esc(f.dia)}</h2>
    <label>Quem cozinha</label>
    <div class="checks" id="r-coz">
      ${S.d.pessoas
        .map(
          (p) =>
            `<label><input type="checkbox" value="${p.id}" ${(r.cozinheiros || []).includes(p.id) ? 'checked' : ''}> ${esc(p.nome)}</label>`
        )
        .join('')}
    </div>
    <label for="r-obs">Observações</label>
    <input id="r-obs" value="${esc(r.observacoes || '')}" placeholder="Ex.: churrasco, fogão a lenha">
    <p>${alterado(r)}</p>
    ${blocoCopiar(r)}
    ${blocoMover(r)}
    <div class="linha-botoes">
      <button class="btn" id="r-ok">Salvar</button>
      <button class="btn sec" id="r-x">Fechar</button>
      <button class="btn perigo" id="r-del">Apagar refeição</button>
    </div>`);
  $('#r-x').onclick = fecharModal;
  $('#r-ok').onclick = async () => {
    const cozinheiros = [...document.querySelectorAll('#r-coz input:checked')].map((i) => i.value);
    fecharModal();
    await salvar(`refeicoes/${id}`, 'PATCH', { cozinheiros, observacoes: $('#r-obs').value.trim() || null }, 'Salvo');
  };
  if ($('#cp-ok')) {
    $('#cp-todos').onclick = () => document.querySelectorAll('#cp-dias input').forEach((i) => (i.checked = true));
    $('#cp-ok').onclick = async () => {
      const destinos = [...document.querySelectorAll('#cp-dias input:checked')].map((i) => i.value);
      if (!destinos.length) return aviso('Marque pelo menos um dia');
      const trocar = destinos.filter((d) => S.d.pratos.some((p) => p.refeicao_id === d)).length;
      if (trocar && !confirm(`${trocar} dia(s) marcado(s) já têm pratos, e eles serão trocados por estes. Continuar?`)) return;
      fecharModal();
      await salvar('copiar', 'POST', { origem: id, destinos }, `Copiado para ${destinos.length} dia(s)`);
    };
  }
  if ($('#mv-ok')) {
    $('#mv-ok').onclick = () => {
      const destino = $('#mv-destino').value;
      if (!destino) return aviso('Escolha para qual refeição');
      pedirMover(id, destino);
    };
  }
  $('#r-del').onclick = async () => {
    if (!confirm('Apagar esta refeição e os pratos dela?')) return;
    fecharModal();
    await salvar(`refeicoes/${id}`, 'DELETE', null, 'Refeição apagada');
  };
}

// Copiar os pratos desta refeição para a mesma refeição em outros dias
function blocoCopiar(r) {
  const nPratos = S.d.pratos.filter((p) => p.refeicao_id === r.id).length;
  if (!nPratos) return '';
  const outras = S.d.refeicoes
    .filter((x) => x.tipo === r.tipo && x.id !== r.id)
    .sort((a, b) => a.data.localeCompare(b.data));
  if (!outras.length) return '';
  return `<h3 style="margin-top:16px">Copiar para outros dias</h3>
    <p class="meta">Copia ${nPratos === 1 ? 'o prato' : `os ${nPratos} pratos`} desta refeição, com os ingredientes, para o ${esc(TIPOS[r.tipo].toLowerCase())} dos dias marcados. Cada dia entra na lista de compras.</p>
    <div class="checks" id="cp-dias">
      ${outras
        .map((x) => {
          const tem = S.d.pratos.filter((p) => p.refeicao_id === x.id).length;
          return `<label><input type="checkbox" value="${x.id}" ${tem ? '' : 'checked'}> ${esc(fmtData(x.data).dia)}${
            tem ? ' <span class="meta">(já tem pratos)</span>' : ''
          }</label>`;
        })
        .join('')}
    </div>
    <div class="linha-botoes">
      <button class="btn" id="cp-ok">Copiar</button>
      <button class="btn sec" id="cp-todos">Marcar todos</button>
    </div>`;
}

function novoPrato(refeicaoId) {
  abrirModal(`
    <h2>Novo prato</h2>
    <label for="np-nome">Nome do prato</label>
    <input id="np-nome" placeholder="Ex.: Picanha na brasa">
    <div class="linha-botoes">
      <button class="btn" id="np-ok">Criar</button>
      <button class="btn sec" id="np-x">Cancelar</button>
    </div>`);
  $('#np-nome').focus();
  $('#np-x').onclick = fecharModal;
  $('#np-ok').onclick = async () => {
    const nome = $('#np-nome').value.trim();
    if (!nome) return;
    const p = await api('pratos', 'POST', { refeicao_id: refeicaoId, nome });
    await recarregar();
    modalPrato(p.id);
  };
}

function formIngrediente(prefixo, g) {
  const it = g ? S.d.itens.find((i) => i.id === g.item_id) : null;
  const un = g?.unidade || 'un';
  return `
    <datalist id="${prefixo}-lista">${S.d.itens.map((i) => `<option value="${esc(i.nome)}">`).join('')}</datalist>
    <label>Item</label>
    <input id="${prefixo}-item" list="${prefixo}-lista" placeholder="Ex.: cebola" autocomplete="off" value="${esc(it?.nome || '')}">
    <div class="grade-2">
      <div><label>Quantidade</label><input id="${prefixo}-qtd" type="number" inputmode="decimal" step="any" min="0" value="${g ? esc(g.quantidade) : ''}"></div>
      <div><label>Unidade</label><select id="${prefixo}-un">${(UNIDADES.includes(un) ? UNIDADES : [...UNIDADES, un]).map((u) => `<option value="${esc(u)}" ${u === un ? 'selected' : ''}>${esc(fmtUn(u, 2))}</option>`).join('')}</select></div>
    </div>`;
}

function ligarFormIngrediente(prefixo) {
  // Ao escolher um item já cadastrado, preenche a unidade
  $(`#${prefixo}-item`).addEventListener('change', (e) => {
    const it = S.d.itens.find((i) => i.nome.toLowerCase() === e.target.value.trim().toLowerCase());
    if (it) $(`#${prefixo}-un`).value = UNIDADES.includes(it.unidade_padrao) ? it.unidade_padrao : 'un';
  });
}

function lerFormIngrediente(prefixo) {
  return {
    nome_item: $(`#${prefixo}-item`).value.trim(),
    quantidade: Number(String($(`#${prefixo}-qtd`).value).replace(',', '.')) || 0,
    unidade: $(`#${prefixo}-un`).value,
  };
}

// Linha de um ingrediente com Editar e Remover; ao editar, vira um formulário no lugar
function linhaIngrediente(g) {
  const it = S.d.itens.find((i) => i.id === g.item_id);
  return `<div class="ingrediente" data-linha-ing="${g.id}">
    <span>${esc(it?.nome || '?')} <span class="qtd">${esc(fmtQtdUn(g.quantidade, g.unidade))}</span></span>
    <span class="acoes-ing">
      <button class="btn link peq" data-edit-ing="${g.id}">editar</button>
      <button class="btn link peq" data-del-ing="${g.id}">remover</button>
    </span>
  </div>`;
}

function ligarLinhasIngrediente(raiz, depois) {
  raiz.querySelectorAll('[data-del-ing]').forEach(
    (b) =>
      (b.onclick = async () => {
        await api(`ingredientes/${b.dataset.delIng}`, 'DELETE');
        await recarregar();
        depois();
        aviso('Removido');
      })
  );
  raiz.querySelectorAll('[data-edit-ing]').forEach(
    (b) =>
      (b.onclick = () => {
        const g = S.d.ingredientes.find((x) => x.id === b.dataset.editIng);
        if (!g) return;
        const linha = raiz.querySelector(`[data-linha-ing="${g.id}"]`);
        const pre = 'ed' + g.id.slice(0, 8);
        linha.outerHTML = `<div class="edicao-ing" data-linha-ing="${g.id}">
          ${formIngrediente(pre, g)}
          <div class="linha-botoes">
            <button class="btn" id="${pre}-ok">Salvar</button>
            <button class="btn sec" id="${pre}-x">Cancelar</button>
          </div>
        </div>`;
        ligarFormIngrediente(pre);
        $(`#${pre}-qtd`).focus();
        $(`#${pre}-x`).onclick = depois;
        $(`#${pre}-ok`).onclick = async () => {
          const dados = lerFormIngrediente(pre);
          if (!dados.nome_item) return aviso('Informe o item');
          await api(`ingrediente/${g.id}`, 'PATCH', dados);
          await recarregar();
          depois();
          aviso('Salvo');
        };
      })
  );
}

function modalPrato(id) {
  const p = S.d.pratos.find((x) => x.id === id);
  if (!p) return fecharModal();
  const r = S.d.refeicoes.find((x) => x.id === p.refeicao_id);
  const ings = S.d.ingredientes.filter((g) => g.prato_id === id);
  abrirModal(`
    <label for="p-nome">Nome do prato</label>
    <input id="p-nome" class="titulo-editavel" value="${esc(p.nome)}">
    <p class="meta">${esc(TIPOS[r?.tipo] || '')} · ${esc(r ? fmtData(r.data).dia : '')} · quantidades para 8 pessoas</p>
    <div id="p-ings">
      ${ings.map(linhaIngrediente).join('') || '<p class="vazio">Nenhum ingrediente ainda.</p>'}
    </div>
    <h3 style="margin-top:16px">Adicionar ingredientes</h3>
    <p class="meta">Escreva tudo de uma vez, separando com ponto e vírgula. Ex.: arroz 3 x; tomate 5u; azeite 1l; sal 1 cc</p>
    <textarea id="pi-texto" class="texto-ings" placeholder="arroz 3 x; tomate 5u; azeite 1l" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
    <div id="pi-previa"></div>
    <div class="linha-botoes"><button class="btn" id="pi-ok" disabled>Adicionar</button></div>
    <p class="meta">Unidades: u (unidade), kg, g, l (litro), ml, x (xícara), cs (colher de sopa), cc (colher de chá), pct, cx, lata, garrafa, dz, maço, pote, saco.</p>
    <label for="p-obs" style="margin-top:18px">Observações</label>
    <textarea id="p-obs" class="texto-obs" placeholder="Ex.: receita da Marcia; assar 40 min a 180 graus; servir com salada">${esc(p.observacoes || '')}</textarea>
    <div id="p-obs-previa"></div>
    <p class="meta">O nome e as observações são salvos quando você sai do campo.</p>
    <p>${alterado(p)}</p>
    <div class="linha-botoes">
      <button class="btn sec" id="p-x">Fechar</button>
      <button class="btn perigo" id="p-del">Apagar prato</button>
    </div>`);
  const reabrir = () => modalPrato(id);
  ligarLinhasIngrediente($('#p-ings'), reabrir);
  $('#p-x').onclick = fecharModal;
  const previa = () => {
    const lidos = lerVariosIngredientes($('#pi-texto').value);
    $('#pi-previa').innerHTML = lidos.length
      ? `<div class="previa-ings">${lidos
          .map(
            (g) => `<div class="ingrediente"><span>${esc(g.nome_item)}</span><span class="qtd">${
              g.quantidade == null ? '<span class="erro">sem quantidade</span>' : esc(fmtQtdUn(g.quantidade, g.unidade))
            }${g.unidadeNova ? ' <span class="meta">(unidade nova)</span>' : ''}</span></div>`
          )
          .join('')}</div>`
      : '';
    const ok = $('#pi-ok');
    ok.disabled = !lidos.length;
    ok.textContent = lidos.length > 1 ? `Adicionar ${lidos.length} ingredientes` : 'Adicionar';
    return lidos;
  };
  $('#pi-texto').addEventListener('input', previa);
  $('#pi-ok').onclick = async () => {
    const lidos = previa();
    if (!lidos.length) return aviso('Escreva pelo menos um ingrediente');
    if (lidos.length > 30) return aviso('Coloque no máximo 30 de cada vez');
    const itens = lidos.map((g) => ({ nome_item: g.nome_item, quantidade: g.quantidade ?? 0, unidade: g.unidade }));
    $('#pi-ok').disabled = true;
    try {
      await api('ingredientes-lote', 'POST', { prato_id: id, itens });
    } catch {
      $('#pi-ok').disabled = false;
      return;
    }
    await recarregar();
    reabrir();
    aviso(itens.length > 1 ? `${itens.length} ingredientes adicionados` : 'Ingrediente adicionado');
  };
  const salvarCampos = async () => {
    const nome = $('#p-nome').value.trim() || p.nome;
    const observacoes = $('#p-obs').value.trim() || null;
    if (nome === p.nome && observacoes === (p.observacoes || null)) return;
    await api(`pratos/${id}`, 'PATCH', { nome, observacoes });
    await recarregar();
    aviso('Salvo');
  };
  $('#p-nome').onchange = salvarCampos;
  $('#p-obs').onchange = salvarCampos;
  const previaObs = () => ($('#p-obs-previa').innerHTML = listaObs($('#p-obs').value));
  $('#p-obs').addEventListener('input', previaObs);
  previaObs();
  $('#p-del').onclick = async () => {
    if (!confirm('Apagar este prato e os ingredientes dele?')) return;
    fecharModal();
    await salvar(`pratos/${id}`, 'DELETE', null, 'Prato apagado');
  };
}

// ----- Compras -----
// ----- Lista de compras: junta os itens iguais -----
// Tira marcadores colados de receitas ("•", "☐", "-"), caracteres invisíveis e vírgula no fim
function limparNomeItem(nome) {
  return String(nome || '')
    .replace(/[\u200B-\u200F\u2060\uFEFF\uFE0E\uFE0F]/g, '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/[\s,.;:]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}
// Nomes diferentes que são o mesmo produto na compra (o João pediu para juntar)
const MESMO_PRODUTO = {
  trigo: 'farinha de trigo',
  'cebola media': 'cebola',
  'dente de alho': 'alho',
};
const NOME_PRODUTO = { 'farinha de trigo': 'Farinha de trigo', cebola: 'Cebola', alho: 'Alho' };
// Mesmo item com maiúsculas, acentos ou plural diferentes vira a mesma chave
function chaveItem(nome) {
  const k = semAcento(limparNomeItem(nome).toLowerCase())
    .split(' ')
    .map((w) => (w.length > 3 && /oes$/.test(w) ? w.slice(0, -3) + 'ao' : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w))
    .join(' ');
  return MESMO_PRODUTO[k] || k;
}
// g e kg somam juntos; ml e L também. O resto soma só quando a unidade é igual.
function somarQuantidades(partes) {
  const massa = { g: 1, kg: 1000 };
  const volume = { ml: 1, L: 1000 };
  const somas = new Map();
  let semQtd = false;
  for (const { quantidade, unidade } of partes) {
    const q = Number(quantidade) || 0;
    if (!q) {
      semQtd = true;
      continue;
    }
    const chave = unidade in massa ? '#massa' : unidade in volume ? '#volume' : unidade;
    const fator = massa[unidade] || volume[unidade] || 1;
    somas.set(chave, (somas.get(chave) || 0) + q * fator);
  }
  const textos = [...somas].map(([chave, q]) => {
    if (chave === '#massa') return q >= 1000 ? fmtQtdUn(Math.round(q) / 1000, 'kg') : fmtQtdUn(Math.round(q * 10) / 10, 'g');
    if (chave === '#volume') return q >= 1000 ? fmtQtdUn(Math.round(q) / 1000, 'L') : fmtQtdUn(Math.round(q * 10) / 10, 'ml');
    return fmtQtdUn(Math.round(q * 1000) / 1000, chave);
  });
  return textos.length ? textos.join(' + ') : semQtd ? 'sem quantidade' : '';
}
function origemIngrediente(g) {
  const p = g.prato_id && S.d.pratos.find((x) => x.id === g.prato_id);
  if (!p) return { texto: 'Avulso', ordem: '9' };
  const r = S.d.refeicoes.find((x) => x.id === p.refeicao_id);
  const quando = r ? `${TIPOS[r.tipo] || r.tipo} ${fmtData(r.data).dia}` : '';
  return { texto: `${p.nome}${quando ? ` (${quando})` : ''}`, ordem: r ? r.data + r.ordem : '8' };
}
function listaJunta() {
  const grupos = new Map();
  for (const l of S.d.lista) {
    const k = chaveItem(l.nome);
    if (!grupos.has(k)) grupos.set(k, { chave: k, linhas: [], ids: [], nomes: new Map() });
    const gr = grupos.get(k);
    gr.linhas.push(l);
    if (!gr.ids.includes(l.item_id)) gr.ids.push(l.item_id);
  }
  return [...grupos.values()]
    .map((gr) => {
      const ings = S.d.ingredientes.filter((g) => gr.ids.includes(g.item_id));
      // Nome mostrado: o jeito de escrever que mais aparece, de preferência com maiúscula
      for (const g of ings) {
        const nome = limparNomeItem(S.d.itens.find((i) => i.id === g.item_id)?.nome);
        if (nome) gr.nomes.set(nome, (gr.nomes.get(nome) || 0) + 1);
      }
      for (const l of gr.linhas) if (!gr.nomes.size) gr.nomes.set(limparNomeItem(l.nome), 1);
      const nome = NOME_PRODUTO[gr.chave] || [...gr.nomes].sort((a, b) => b[1] - a[1] || (/^\p{Lu}/u.test(b[0]) ? 1 : 0) - (/^\p{Lu}/u.test(a[0]) ? 1 : 0))[0][0];
      const status = gr.linhas.every((l) => l.status === gr.linhas[0].status) ? gr.linhas[0].status : 'a_comprar';
      const resp = gr.linhas.find((l) => l.responsavel_id);
      const valores = new Map(gr.linhas.filter((l) => l.valor_pago != null).map((l) => [l.item_id, Number(l.valor_pago)]));
      const origens = ings
        .map((g) => ({ ...origemIngrediente(g), qtd: Number(g.quantidade) ? fmtQtdUn(g.quantidade, g.unidade) : '' }))
        .sort((a, b) => a.ordem.localeCompare(b.ordem));
      return {
        nome: nome.charAt(0).toUpperCase() + nome.slice(1),
        ids: gr.ids,
        quantidade: somarQuantidades(gr.linhas.map((l) => ({ quantidade: l.quantidade, unidade: l.unidade }))),
        status,
        responsavel_id: resp?.responsavel_id || null,
        responsavel: resp?.responsavel || null,
        valor_pago: valores.size ? [...valores.values()].reduce((a, b) => a + b, 0) : null,
        origens,
        ultimo: gr.linhas.filter((l) => l.alterado_em).sort((a, b) => b.alterado_em.localeCompare(a.alterado_em))[0],
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
async function salvarGrupo(ids, campos, msg) {
  for (const id of ids) await api(`compras/${id}`, 'PUT', campos);
  await recarregar();
  aviso(msg);
}

function renderCompras() {
  const euId = S.d.pessoas.find((p) => p.nome === S.eu)?.id;
  const todos = listaJunta();
  S.grupos = todos;
  let lista = todos;
  if (S.filtroMeus) lista = lista.filter((l) => l.responsavel_id === euId);
  if (S.filtroFalta) lista = lista.filter((l) => l.status === 'a_comprar');
  const total = todos.length;
  const semDono = todos.filter((l) => !l.responsavel_id).length;
  const falta = todos.filter((l) => l.status === 'a_comprar').length;
  const opPessoas = (sel) =>
    `<option value="">Ninguém ainda</option>` +
    S.d.pessoas.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('');

  app.innerHTML = `
    <div class="resumo">
      <div><b>${total}</b><span class="meta">itens</span></div>
      <div><b>${falta}</b><span class="meta">a comprar</span></div>
      <div><b>${semDono}</b><span class="meta">sem responsável</span></div>
    </div>
    <div class="filtros">
      <button class="chip ${S.filtroMeus ? 'ativo' : ''}" id="f-meus">Só o que é meu</button>
      <button class="chip ${S.filtroFalta ? 'ativo' : ''}" id="f-falta">Só o que falta</button>
      <button class="chip" id="f-zap">Copiar para o WhatsApp</button>
    </div>
    ${
      lista.length
        ? `<section class="cartao"><h2>Lista de compras</h2>
          <p class="meta">Itens iguais de pratos diferentes aparecem juntos, com as quantidades somadas.</p>
          ${lista
            .map(
              (l, i) => `<div class="item ${l.status !== 'a_comprar' ? 'feito' : ''}">
              <div class="item-topo"><span class="item-nome">${esc(l.nome)}</span><span class="qtd">${esc(l.quantidade)}</span></div>
              <details class="origens"><summary>De onde vem (${l.origens.length})</summary><ul>${l.origens
                .map((o) => `<li>${esc(o.texto)}${o.qtd ? `: <b>${esc(o.qtd)}</b>` : ''}</li>`)
                .join('')}</ul></details>
              <div class="grade-3">
                <select data-resp="${i}" aria-label="Quem compra">${opPessoas(l.responsavel_id)}</select>
                <select data-status="${i}" aria-label="Situação">${Object.entries(STATUS)
                  .map(([k, v]) => `<option value="${k}" ${k === l.status ? 'selected' : ''}>${esc(v)}</option>`)
                  .join('')}</select>
                <input data-valor="${i}" type="number" inputmode="decimal" step="0.01" min="0" placeholder="R$ pago" value="${l.valor_pago ?? ''}" aria-label="Valor pago">
              </div>
              ${alterado(l.ultimo)}
            </div>`
            )
            .join('')}
        </section>`
        : '<p class="vazio">Nada na lista com esse filtro. Os itens entram aqui quando vocês adicionam ingredientes nos pratos.</p>'
    }
    <section class="cartao">
      <h2>Item avulso</h2>
      <p class="meta">Coisas que não são de um prato: carvão, gelo, papel higiênico, ração do Hobbit…</p>
      ${formIngrediente('av')}
      <div class="linha-botoes"><button class="btn" id="av-ok">Adicionar à lista</button></div>
      ${renderAvulsos()}
    </section>`;

  $('#f-meus').onclick = () => ((S.filtroMeus = !S.filtroMeus), render());
  $('#f-falta').onclick = () => ((S.filtroFalta = !S.filtroFalta), render());
  $('#f-zap').onclick = copiarLista;
  ligarFormIngrediente('av');
  $('#av-ok').onclick = async () => {
    const dados = lerFormIngrediente('av');
    if (!dados.nome_item) return aviso('Informe o item');
    await salvar('ingrediente', 'POST', { ...dados, prato_id: null }, 'Item adicionado');
  };
  const grupo = (el, k) => lista[Number(el.dataset[k])];
  app.querySelectorAll('[data-resp]').forEach(
    (s) => (s.onchange = () => salvarGrupo(grupo(s, 'resp').ids, { responsavel_id: s.value || null }, 'Salvo'))
  );
  app.querySelectorAll('[data-status]').forEach(
    (s) => (s.onchange = () => salvarGrupo(grupo(s, 'status').ids, { status: s.value }, 'Salvo'))
  );
  // O valor pago fica guardado em um item só, para não contar duas vezes
  app.querySelectorAll('[data-valor]').forEach(
    (i) =>
      (i.onchange = async () => {
        const ids = grupo(i, 'valor').ids;
        const valor = i.value === '' ? null : Number(i.value);
        await api(`compras/${ids[0]}`, 'PUT', { valor_pago: valor });
        for (const id of ids.slice(1)) await api(`compras/${id}`, 'PUT', { valor_pago: null });
        await recarregar();
        aviso('Salvo');
      })
  );
  if ($('#av-lista')) ligarLinhasIngrediente($('#av-lista'), render);
}

function renderAvulsos() {
  const avs = S.d.ingredientes.filter((g) => !g.prato_id);
  if (!avs.length) return '';
  return `<h3 style="margin-top:14px">Avulsos já na lista</h3><div id="av-lista">${avs.map(linhaIngrediente).join('')}</div>`;
}

async function copiarLista() {
  let lista = listaJunta();
  const euId = S.d.pessoas.find((p) => p.nome === S.eu)?.id;
  if (S.filtroMeus) lista = lista.filter((l) => l.responsavel_id === euId);
  if (S.filtroFalta) lista = lista.filter((l) => l.status === 'a_comprar');
  let txt = '*Lista de compras · Rio dos Cedros*\n\n';
  for (const l of lista) {
    const marca = l.status === 'a_comprar' ? '☐' : '☑';
    txt += `${marca} ${l.nome}: ${l.quantidade}${l.responsavel ? ` (${l.responsavel})` : ''}\n`;
  }
  try {
    await navigator.clipboard.writeText(txt);
    aviso('Lista copiada');
  } catch {
    abrirModal(`<h2>Copie a lista</h2><textarea readonly>${esc(txt)}</textarea>
      <div class="linha-botoes"><button class="btn sec" onclick="document.getElementById('modal').close()">Fechar</button></div>`);
  }
}

// ----- O que cada um vai levar -----
function renderLevar() {
  const levar = S.d.levar || [];
  const euId = S.d.pessoas.find((p) => p.nome === S.eu)?.id;
  let lista = levar;
  if (S.levarMeu) lista = lista.filter((l) => l.pessoa_id === euId);
  if (S.levarFalta) lista = lista.filter((l) => !l.separado);
  const porPessoa = agrupar(lista, (l) => l.pessoa_id);
  const falta = levar.filter((l) => !l.separado).length;
  const opPessoas = S.d.pessoas.map((p) => `<option value="${p.id}" ${p.id === euId ? 'selected' : ''}>${esc(p.nome)}</option>`).join('');
  app.innerHTML = `
    <section class="cartao">
      <h2>O que cada um vai levar</h2>
      <p class="meta">Coisas de casa: frigideira, batedeira, cooler… Dá para colocar várias de uma vez, separando com ponto e vírgula.</p>
      <label for="lv-pessoa">Quem leva</label>
      <select id="lv-pessoa">${opPessoas}</select>
      <label for="lv-itens">O que</label>
      <textarea id="lv-itens" class="texto-obs" placeholder="frigideira grande; batedeira; cooler"></textarea>
      <div id="lv-previa"></div>
      <div class="linha-botoes"><button class="btn" id="lv-ok" disabled>Adicionar</button></div>
    </section>
    ${
      levar.length
        ? `<div class="resumo">
            <div><b>${levar.length}</b><span class="meta">coisas</span></div>
            <div><b>${falta}</b><span class="meta">falta separar</span></div>
          </div>
          <div class="filtros">
            <button class="chip ${S.levarMeu ? 'ativo' : ''}" id="lv-meu">Só o meu</button>
            <button class="chip ${S.levarFalta ? 'ativo' : ''}" id="lv-falta">Só o que falta separar</button>
          </div>`
        : ''
    }
    ${
      S.d.pessoas
        .filter((p) => porPessoa[p.id])
        .map((p) => {
          const itens = porPessoa[p.id];
          return `<section class="cartao">
            <div class="pessoa-titulo"><h2>${esc(p.nome)}</h2><small>${itens.length} ${itens.length === 1 ? 'coisa' : 'coisas'}</small></div>
            ${itens
              .map(
                (l) => `<div class="levar-item ${l.separado ? 'feito' : ''}">
                  <label><input type="checkbox" data-lv-sep="${l.id}" ${l.separado ? 'checked' : ''}><span>${esc(l.item)}</span></label>
                  <button class="btn link peq" data-lv-edit="${l.id}">editar</button>
                </div>`
              )
              .join('')}
          </section>`;
        })
        .join('') ||
      (levar.length
        ? '<p class="vazio">Nada com esse filtro.</p>'
        : '<p class="vazio">Ninguém colocou nada ainda.</p>')
    }`;
  const previa = () => {
    const partes = linhasObs($('#lv-itens').value);
    $('#lv-previa').innerHTML = listaObs($('#lv-itens').value);
    $('#lv-ok').disabled = !partes.length;
    $('#lv-ok').textContent = partes.length > 1 ? `Adicionar ${partes.length} coisas` : 'Adicionar';
    return partes;
  };
  $('#lv-itens').addEventListener('input', previa);
  $('#lv-ok').onclick = async () => {
    const partes = previa();
    if (!partes.length) return;
    if (partes.length > 30) return aviso('Coloque no máximo 30 de cada vez');
    const pessoa_id = $('#lv-pessoa').value;
    $('#lv-ok').disabled = true;
    try {
      for (const item of partes) await api('levar', 'POST', { pessoa_id, item: item.slice(0, 200) });
    } catch {
      $('#lv-ok').disabled = false;
      return;
    }
    await recarregar();
    aviso(partes.length > 1 ? `${partes.length} coisas adicionadas` : 'Adicionado');
  };
  if ($('#lv-meu')) {
    $('#lv-meu').onclick = () => ((S.levarMeu = !S.levarMeu), render());
    $('#lv-falta').onclick = () => ((S.levarFalta = !S.levarFalta), render());
  }
  app.querySelectorAll('[data-lv-sep]').forEach(
    (c) => (c.onchange = () => salvar(`levar/${c.dataset.lvSep}`, 'PATCH', { separado: c.checked }, c.checked ? 'Separado' : 'Desmarcado'))
  );
  app.querySelectorAll('[data-lv-edit]').forEach((b) => (b.onclick = () => modalLevar(b.dataset.lvEdit)));
}
function modalLevar(id) {
  const l = (S.d.levar || []).find((x) => x.id === id);
  if (!l) return;
  abrirModal(`
    <h2>Editar</h2>
    <label for="ml-item">O que</label>
    <input id="ml-item" value="${esc(l.item)}">
    <label for="ml-pessoa">Quem leva</label>
    <select id="ml-pessoa">${S.d.pessoas.map((p) => `<option value="${p.id}" ${p.id === l.pessoa_id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>
    <p>${alterado(l)}</p>
    <div class="linha-botoes">
      <button class="btn" id="ml-ok">Salvar</button>
      <button class="btn sec" id="ml-x">Fechar</button>
      <button class="btn perigo" id="ml-del">Tirar da lista</button>
    </div>`);
  $('#ml-x').onclick = fecharModal;
  $('#ml-ok').onclick = async () => {
    const item = $('#ml-item').value.trim();
    if (!item) return aviso('Escreva o que vai levar');
    fecharModal();
    await salvar(`levar/${id}`, 'PATCH', { item: item.slice(0, 200), pessoa_id: $('#ml-pessoa').value }, 'Salvo');
  };
  $('#ml-del').onclick = async () => {
    fecharModal();
    await salvar(`levar/${id}`, 'DELETE', null, 'Tirado da lista');
  };
}

// ----- A casa -----
function renderCasa() {
  app.innerHTML =
    S.d.casa
      .map(
        (b) => `<section class="cartao">
          <div class="refeicao-topo"><h2>${esc(b.titulo)}</h2><button class="btn link peq" data-casa="${b.id}">editar</button></div>
          <div class="bloco-texto">${linkify(b.texto)}</div>
          ${alterado(b)}
        </section>`
      )
      .join('') +
    `<div class="linha-botoes"><button class="btn sec" id="casa-novo">+ novo bloco</button></div>`;
  app.querySelectorAll('[data-casa]').forEach((b) => (b.onclick = () => modalCasa(b.dataset.casa)));
  $('#casa-novo').onclick = () => modalCasa(null);
}

function modalCasa(id) {
  const b = id ? S.d.casa.find((x) => x.id === id) : { titulo: '', texto: '' };
  abrirModal(`
    <h2>${id ? 'Editar' : 'Novo bloco'}</h2>
    <label for="c-tit">Título</label>
    <input id="c-tit" value="${esc(b.titulo)}">
    <label for="c-txt">Texto</label>
    <textarea id="c-txt">${esc(b.texto)}</textarea>
    <div class="linha-botoes">
      <button class="btn" id="c-ok">Salvar</button>
      <button class="btn sec" id="c-x">Fechar</button>
      ${id ? '<button class="btn perigo" id="c-del">Apagar</button>' : ''}
    </div>`);
  $('#c-x').onclick = fecharModal;
  $('#c-ok').onclick = async () => {
    const titulo = $('#c-tit').value.trim();
    if (!titulo) return aviso('Informe o título');
    const texto = $('#c-txt').value;
    fecharModal();
    if (id) await salvar(`casa/${id}`, 'PATCH', { titulo, texto }, 'Salvo');
    else await salvar('casa', 'POST', { titulo, texto, ordem: S.d.casa.length + 1 }, 'Bloco criado');
  };
  if (id)
    $('#c-del').onclick = async () => {
      if (!confirm('Apagar este bloco?')) return;
      fecharModal();
      await salvar(`casa/${id}`, 'DELETE', null, 'Apagado');
    };
}

// ----- Quem vai -----
function renderPessoas() {
  const casais = agrupar(S.d.pessoas, (p) => p.casal);
  app.innerHTML = `
    <section class="cartao">
      <h2>8 pessoas e o Hobbit 🐶</h2>
      ${Object.keys(casais)
        .map((c) => `<div class="refeicao"><span class="tipo">${esc(c)}</span></div>`)
        .join('')}
      <div class="refeicao"><span class="tipo">Hobbit</span> <span class="meta">(com Rodrigo e Bruna)</span></div>
    </section>
    <section class="cartao">
      <h2>Você</h2>
      <p>Este celular está como <b>${esc(S.eu)}</b>.</p>
      <div class="linha-botoes">
        <button class="btn sec" id="trocar">Não sou eu</button>
        <button class="btn sec" id="sair">Sair</button>
      </div>
    </section>`;
  $('#trocar').onclick = trocarEu;
  $('#sair').onclick = async () => {
    await api('sair', 'POST').catch(() => {});
    telaEntrar();
  };
}

function trocarEu() {
  S.eu = '';
  localStorage.removeItem('vg_eu');
  render();
}

// ---------- Eventos gerais ----------
document.querySelectorAll('#abas button').forEach(
  (b) =>
    (b.onclick = () => {
      S.aba = b.dataset.aba;
      window.scrollTo(0, 0);
      render();
    })
);
$('#btn-eu').onclick = () => {
  S.aba = 'pessoas';
  render();
};
// Atualiza ao voltar para o app (outra pessoa pode ter mudado algo)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.d && !modal.open) recarregar().catch(() => {});
});

iniciar();
