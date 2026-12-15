'use strict';

// ---------- Estado ----------
const S = {
  aba: 'cardapio',
  eu: localStorage.getItem('vg_eu') || '',
  d: null, // dados vindos da API
  filtroMeus: false,
  filtroFalta: false,
};

const TIPOS = { cafe: 'Café da manhã', almoco: 'Almoço', lanche: 'Lanche', jantar: 'Jantar', ceia: 'Ceia de Réveillon' };
const CATEGORIAS = {
  acougue: 'Açougue',
  hortifruti: 'Hortifrúti',
  mercearia: 'Mercearia',
  bebidas: 'Bebidas',
  limpeza_casa: 'Limpeza e casa',
  hobbit: 'Hobbit',
  outros: 'Outros',
};
const STATUS = { a_comprar: 'A comprar', comprado: 'Comprado', levo_de_casa: 'Levo de casa' };
const UNIDADES = ['un', 'kg', 'g', 'L', 'ml', 'pacote', 'caixa', 'lata', 'garrafa', 'dúzia', 'maço', 'pote', 'saco'];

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
  ({ cardapio: renderCardapio, compras: renderCompras, casa: renderCasa, pessoas: renderPessoas })[S.aba]();
}

function agrupar(lista, chave) {
  return lista.reduce((acc, x) => ((acc[chave(x)] ||= []).push(x), acc), {});
}

// ----- Cardápio -----
function renderCardapio() {
  const porDia = agrupar(S.d.refeicoes, (r) => r.data);
  const dias = Object.keys(porDia).sort();
  app.innerHTML =
    dias
      .map((dia) => {
        const f = fmtData(dia);
        const refs = porDia[dia].sort((a, b) => a.ordem - b.ordem);
        return `<section class="cartao">
          <div class="dia-titulo"><h2>${esc(f.semana)}</h2><small>${esc(f.dia)}</small></div>
          ${refs.map(renderRefeicao).join('')}
          <div class="linha-botoes"><button class="btn link" data-nova-ref="${esc(dia)}">+ refeição neste dia</button></div>
        </section>`;
      })
      .join('') || '<p class="vazio">Nenhuma refeição cadastrada.</p>';

  app.querySelectorAll('[data-ref]').forEach((b) => (b.onclick = () => modalRefeicao(b.dataset.ref)));
  app.querySelectorAll('[data-novo-prato]').forEach((b) => (b.onclick = () => novoPrato(b.dataset.novoPrato)));
  app.querySelectorAll('[data-prato]').forEach((li) => (li.onclick = () => modalPrato(li.dataset.prato)));
  app.querySelectorAll('[data-nova-ref]').forEach((b) => (b.onclick = () => novaRefeicao(b.dataset.novaRef)));
}

function renderRefeicao(r) {
  const pratos = S.d.pratos.filter((p) => p.refeicao_id === r.id);
  const coz = (r.cozinheiros || []).map((id) => pessoa(id)?.nome).filter(Boolean);
  return `<div class="refeicao">
    <div class="refeicao-topo">
      <span class="tipo">${esc(TIPOS[r.tipo] || r.tipo)}</span>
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
    <div class="checks">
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
    <div class="linha-botoes">
      <button class="btn" id="r-ok">Salvar</button>
      <button class="btn sec" id="r-x">Fechar</button>
      <button class="btn perigo" id="r-del">Apagar refeição</button>
    </div>`);
  $('#r-x').onclick = fecharModal;
  $('#r-ok').onclick = async () => {
    const cozinheiros = [...document.querySelectorAll('#modal-corpo .checks input:checked')].map((i) => i.value);
    fecharModal();
    await salvar(`refeicoes/${id}`, 'PATCH', { cozinheiros, observacoes: $('#r-obs').value.trim() || null }, 'Salvo');
  };
  $('#r-del').onclick = async () => {
    if (!confirm('Apagar esta refeição e os pratos dela?')) return;
    fecharModal();
    await salvar(`refeicoes/${id}`, 'DELETE', null, 'Refeição apagada');
  };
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

function formIngrediente(prefixo) {
  return `
    <datalist id="${prefixo}-lista">${S.d.itens.map((i) => `<option value="${esc(i.nome)}">`).join('')}</datalist>
    <label>Item</label>
    <input id="${prefixo}-item" list="${prefixo}-lista" placeholder="Ex.: cebola" autocomplete="off">
    <div class="grade-2">
      <div><label>Quantidade</label><input id="${prefixo}-qtd" type="number" inputmode="decimal" step="any" min="0"></div>
      <div><label>Unidade</label><select id="${prefixo}-un">${UNIDADES.map((u) => `<option>${esc(u)}</option>`).join('')}</select></div>
    </div>
    <label>Categoria (só para item novo)</label>
    <select id="${prefixo}-cat">${Object.entries(CATEGORIAS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>`;
}

function ligarFormIngrediente(prefixo) {
  // Ao escolher um item já cadastrado, preenche unidade e categoria
  $(`#${prefixo}-item`).addEventListener('change', (e) => {
    const it = S.d.itens.find((i) => i.nome.toLowerCase() === e.target.value.trim().toLowerCase());
    if (it) {
      $(`#${prefixo}-un`).value = UNIDADES.includes(it.unidade_padrao) ? it.unidade_padrao : 'un';
      $(`#${prefixo}-cat`).value = it.categoria;
    }
  });
}

function lerFormIngrediente(prefixo) {
  return {
    nome_item: $(`#${prefixo}-item`).value.trim(),
    quantidade: Number(String($(`#${prefixo}-qtd`).value).replace(',', '.')) || 0,
    unidade: $(`#${prefixo}-un`).value,
    categoria: $(`#${prefixo}-cat`).value,
  };
}

function modalPrato(id) {
  const p = S.d.pratos.find((x) => x.id === id);
  if (!p) return fecharModal();
  const r = S.d.refeicoes.find((x) => x.id === p.refeicao_id);
  const ings = S.d.ingredientes.filter((g) => g.prato_id === id);
  const item = (iid) => S.d.itens.find((i) => i.id === iid);
  abrirModal(`
    <h2>${esc(p.nome)}</h2>
    <p class="meta">${esc(TIPOS[r?.tipo] || '')} · ${esc(r ? fmtData(r.data).dia : '')} · quantidades para 8 pessoas</p>
    <div>
      ${
        ings
          .map(
            (g) => `<div class="ingrediente">
              <span>${esc(item(g.item_id)?.nome || '?')} <span class="qtd">${esc(fmtQtd(g.quantidade))} ${esc(g.unidade)}</span></span>
              <button class="btn link peq" data-del-ing="${g.id}">remover</button>
            </div>`
          )
          .join('') || '<p class="vazio">Nenhum ingrediente ainda.</p>'
      }
    </div>
    <h3 style="margin-top:16px">Adicionar ingrediente</h3>
    ${formIngrediente('pi')}
    <div class="linha-botoes"><button class="btn" id="pi-ok">Adicionar</button></div>
    <label for="p-nome" style="margin-top:18px">Nome do prato</label>
    <input id="p-nome" value="${esc(p.nome)}">
    <label for="p-obs">Observações</label>
    <input id="p-obs" value="${esc(p.observacoes || '')}" placeholder="Ex.: receita da Marcia">
    <p>${alterado(p)}</p>
    <div class="linha-botoes">
      <button class="btn sec" id="p-ok">Salvar nome</button>
      <button class="btn sec" id="p-x">Fechar</button>
      <button class="btn perigo" id="p-del">Apagar prato</button>
    </div>`);
  ligarFormIngrediente('pi');
  $('#p-x').onclick = fecharModal;
  $('#pi-ok').onclick = async () => {
    const dados = lerFormIngrediente('pi');
    if (!dados.nome_item) return aviso('Informe o item');
    await api('ingrediente', 'POST', { ...dados, prato_id: id });
    await recarregar();
    modalPrato(id);
    aviso('Ingrediente adicionado');
  };
  modal.querySelectorAll('[data-del-ing]').forEach(
    (b) =>
      (b.onclick = async () => {
        await api(`ingredientes/${b.dataset.delIng}`, 'DELETE');
        await recarregar();
        modalPrato(id);
      })
  );
  $('#p-ok').onclick = async () => {
    await api(`pratos/${id}`, 'PATCH', { nome: $('#p-nome').value.trim() || p.nome, observacoes: $('#p-obs').value.trim() || null });
    await recarregar();
    modalPrato(id);
    aviso('Salvo');
  };
  $('#p-del').onclick = async () => {
    if (!confirm('Apagar este prato e os ingredientes dele?')) return;
    fecharModal();
    await salvar(`pratos/${id}`, 'DELETE', null, 'Prato apagado');
  };
}

// ----- Compras -----
function renderCompras() {
  const euId = S.d.pessoas.find((p) => p.nome === S.eu)?.id;
  let lista = S.d.lista;
  if (S.filtroMeus) lista = lista.filter((l) => l.responsavel_id === euId);
  if (S.filtroFalta) lista = lista.filter((l) => l.status === 'a_comprar');
  const total = S.d.lista.length;
  const semDono = S.d.lista.filter((l) => !l.responsavel_id).length;
  const falta = S.d.lista.filter((l) => l.status === 'a_comprar').length;
  const porCat = agrupar(lista, (l) => l.categoria);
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
      Object.keys(CATEGORIAS)
        .filter((c) => porCat[c])
        .map(
          (c) => `<section class="cartao"><h2>${esc(CATEGORIAS[c])}</h2>
          ${porCat[c]
            .map(
              (l) => `<div class="item ${l.status !== 'a_comprar' ? 'feito' : ''}">
              <div class="item-topo"><span class="item-nome">${esc(l.nome)}</span><span class="qtd">${esc(fmtQtd(l.quantidade))} ${esc(l.unidade)}</span></div>
              <div class="meta">Para: ${esc(l.usado_em)}</div>
              <div class="grade-3">
                <select data-resp="${l.item_id}" aria-label="Quem compra">${opPessoas(l.responsavel_id)}</select>
                <select data-status="${l.item_id}" aria-label="Situação">${Object.entries(STATUS)
                  .map(([k, v]) => `<option value="${k}" ${k === l.status ? 'selected' : ''}>${esc(v)}</option>`)
                  .join('')}</select>
                <input data-valor="${l.item_id}" type="number" inputmode="decimal" step="0.01" min="0" placeholder="R$ pago" value="${l.valor_pago ?? ''}" aria-label="Valor pago">
              </div>
              ${alterado(l)}
            </div>`
            )
            .join('')}
        </section>`
        )
        .join('') || '<p class="vazio">Nada na lista com esse filtro. Os itens entram aqui quando vocês adicionam ingredientes nos pratos.</p>'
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
  app.querySelectorAll('[data-resp]').forEach(
    (s) => (s.onchange = () => salvar(`compras/${s.dataset.resp}`, 'PUT', { responsavel_id: s.value || null }, 'Salvo'))
  );
  app.querySelectorAll('[data-status]').forEach(
    (s) => (s.onchange = () => salvar(`compras/${s.dataset.status}`, 'PUT', { status: s.value }, 'Salvo'))
  );
  app.querySelectorAll('[data-valor]').forEach(
    (i) =>
      (i.onchange = () =>
        salvar(`compras/${i.dataset.valor}`, 'PUT', { valor_pago: i.value === '' ? null : Number(i.value) }, 'Salvo'))
  );
  app.querySelectorAll('[data-del-av]').forEach(
    (b) => (b.onclick = () => salvar(`ingredientes/${b.dataset.delAv}`, 'DELETE', null, 'Removido'))
  );
}

function renderAvulsos() {
  const avs = S.d.ingredientes.filter((g) => !g.prato_id);
  if (!avs.length) return '';
  return `<h3 style="margin-top:14px">Avulsos já na lista</h3>` +
    avs
      .map((g) => {
        const it = S.d.itens.find((i) => i.id === g.item_id);
        return `<div class="ingrediente"><span>${esc(it?.nome || '?')} <span class="qtd">${esc(fmtQtd(g.quantidade))} ${esc(g.unidade)}</span></span>
          <button class="btn link peq" data-del-av="${g.id}">remover</button></div>`;
      })
      .join('');
}

async function copiarLista() {
  let lista = S.d.lista;
  const euId = S.d.pessoas.find((p) => p.nome === S.eu)?.id;
  if (S.filtroMeus) lista = lista.filter((l) => l.responsavel_id === euId);
  if (S.filtroFalta) lista = lista.filter((l) => l.status === 'a_comprar');
  const porCat = agrupar(lista, (l) => l.categoria);
  let txt = '*Lista de compras · Rio dos Cedros*\n';
  for (const c of Object.keys(CATEGORIAS)) {
    if (!porCat[c]) continue;
    txt += `\n*${CATEGORIAS[c]}*\n`;
    for (const l of porCat[c]) {
      const marca = l.status === 'a_comprar' ? '☐' : '☑';
      txt += `${marca} ${l.nome}: ${fmtQtd(l.quantidade)} ${l.unidade}${l.responsavel ? ` (${l.responsavel})` : ''}\n`;
    }
  }
  try {
    await navigator.clipboard.writeText(txt);
    aviso('Lista copiada');
  } catch {
    abrirModal(`<h2>Copie a lista</h2><textarea readonly>${esc(txt)}</textarea>
      <div class="linha-botoes"><button class="btn sec" onclick="document.getElementById('modal').close()">Fechar</button></div>`);
  }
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
