// Worker da viagem: serve o site (pasta public) e a API em /api/*.
// Só o Worker fala com o Supabase, com a chave secreta guardada como segredo.
// O navegador nunca vê chave nenhuma: entra com a senha do grupo e recebe um cookie assinado.

const COOKIE = 'vg_sessao';
const enc = new TextEncoder();

// Tabelas que a API pode alterar e os campos permitidos em cada uma
const TABELAS = {
  refeicoes: { tabela: 'vg_refeicoes', campos: ['data', 'tipo', 'cozinheiros', 'observacoes', 'ordem'] },
  pratos: { tabela: 'vg_pratos', campos: ['refeicao_id', 'nome', 'observacoes'] },
  itens: { tabela: 'vg_itens', campos: ['nome', 'categoria', 'unidade_padrao'] },
  ingredientes: { tabela: 'vg_ingredientes', campos: ['prato_id', 'item_id', 'quantidade', 'unidade', 'observacao'] },
  casa: { tabela: 'vg_casa', campos: ['titulo', 'texto', 'ordem'] },
  levar: { tabela: 'vg_levar', campos: ['pessoa_id', 'item', 'separado'] },
};
const CAMPOS_COMPRAS = ['responsavel_id', 'status', 'valor_pago', 'observacao'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch (e) {
      console.error(e);
      return json({ erro: 'Erro no servidor. Tente de novo.' }, 500);
    }
  },
};

async function api(request, env, url) {
  const partes = url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean);
  const metodo = request.method;

  if (!env.SENHA_GRUPO || !env.SUPABASE_SERVICE_KEY) {
    return json({ erro: 'O site ainda não foi configurado (faltam os segredos no Cloudflare).' }, 500);
  }

  if (partes[0] === 'entrar' && metodo === 'POST') {
    const corpo = await request.json().catch(() => ({}));
    if (typeof corpo.senha !== 'string' || !(await igual(corpo.senha, env.SENHA_GRUPO))) {
      await new Promise((r) => setTimeout(r, 800));
      return json({ erro: 'Senha errada.' }, 401);
    }
    const expira = new Date(env.FIM_SESSAO || Date.now() + 30 * 864e5).getTime();
    const token = await assinar(String(expira), env);
    const maxAge = Math.max(60, Math.floor((expira - Date.now()) / 1000));
    return json({ ok: true }, 200, {
      'Set-Cookie': `${COOKIE}=${expira}.${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`,
    });
  }

  if (partes[0] === 'sair' && metodo === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
  }

  if (!(await sessaoValida(request, env))) return json({ erro: 'Entre com a senha do grupo.' }, 401);

  // Escritas só vindas do próprio site
  if (metodo !== 'GET') {
    const origem = request.headers.get('Origin');
    if (origem && origem !== url.origin) return json({ erro: 'Origem não permitida.' }, 403);
  }

  const quem = limpaNome(request.headers.get('X-Pessoa'));
  const db = supabase(env);

  if (partes[0] === 'dados' && metodo === 'GET') {
    const [pessoas, refeicoes, pratos, itens, ingredientes, casa, lista, levar] = await Promise.all([
      db.get('vg_pessoas?select=*&order=ordem'),
      db.get('vg_refeicoes?select=*&order=data,ordem'),
      db.get('vg_pratos?select=*&order=alterado_em'),
      db.get('vg_itens?select=*&order=nome'),
      db.get('vg_ingredientes?select=*&order=alterado_em'),
      db.get('vg_casa?select=*&order=ordem'),
      db.get('vg_lista_compras?select=*&order=categoria,nome'),
      db.get('vg_levar?select=*&order=alterado_em').catch(() => []),
    ]);
    return json({ pessoas, refeicoes, pratos, itens, ingredientes, casa, lista, levar });
  }

  // Ingrediente com nome do item: acha ou cria o item no catálogo
  if (partes[0] === 'ingrediente' && metodo === 'POST') {
    const c = await request.json();
    const nome = String(c.nome_item || '').trim().slice(0, 80);
    if (!nome) return json({ erro: 'Informe o item.' }, 400);
    if (c.prato_id && !UUID.test(c.prato_id)) return json({ erro: 'Prato inválido.' }, 400);
    const itemId = await db.rpc('vg_garantir_item', {
      p_nome: nome,
      p_categoria: 'outros',
      p_unidade: String(c.unidade || 'un').slice(0, 20),
    });
    const linha = await db.insert('vg_ingredientes', {
      prato_id: c.prato_id || null,
      item_id: itemId,
      quantidade: Number(c.quantidade) || 0,
      unidade: String(c.unidade || 'un').slice(0, 20),
      observacao: c.observacao ? String(c.observacao).slice(0, 200) : null,
      alterado_por: quem,
      alterado_em: new Date().toISOString(),
    });
    return json(linha);
  }

  // Vários ingredientes de uma vez (o site já separou o texto por ";")
  if (partes[0] === 'ingredientes-lote' && metodo === 'POST') {
    const c = await request.json();
    if (c.prato_id && !UUID.test(c.prato_id)) return json({ erro: 'Prato inválido.' }, 400);
    const itens = (Array.isArray(c.itens) ? c.itens : [])
      .map((g) => ({
        nome: String(g?.nome_item || '').trim().slice(0, 80),
        quantidade: Number(g?.quantidade) || 0,
        unidade: String(g?.unidade || 'un').slice(0, 20),
      }))
      .filter((g) => g.nome);
    if (!itens.length) return json({ erro: 'Informe pelo menos um item.' }, 400);
    if (itens.length > 30) return json({ erro: 'Coloque no máximo 30 de cada vez.' }, 400);
    // Um item do catálogo por nome (sem diferença de maiúsculas)
    const porNome = new Map();
    for (const g of itens) if (!porNome.has(g.nome.toLowerCase())) porNome.set(g.nome.toLowerCase(), g);
    const nomes = [...porNome.values()];
    const ids = await Promise.all(
      nomes.map((g) => db.rpc('vg_garantir_item', { p_nome: g.nome, p_categoria: 'outros', p_unidade: g.unidade }))
    );
    const idPorNome = new Map(nomes.map((g, i) => [g.nome.toLowerCase(), ids[i]]));
    const agora = new Date().toISOString();
    await db.insertMany(
      'vg_ingredientes',
      itens.map((g) => ({
        prato_id: c.prato_id || null,
        item_id: idPorNome.get(g.nome.toLowerCase()),
        quantidade: g.quantidade,
        unidade: g.unidade,
        alterado_por: quem,
        alterado_em: agora,
      }))
    );
    return json({ ok: true, total: itens.length });
  }

  // Editar um ingrediente já cadastrado (nome do item, quantidade, unidade)
  if (partes[0] === 'ingrediente' && partes[1] && metodo === 'PATCH') {
    if (!UUID.test(partes[1])) return json({ erro: 'Ingrediente inválido.' }, 400);
    const c = await request.json();
    const nome = String(c.nome_item || '').trim().slice(0, 80);
    if (!nome) return json({ erro: 'Informe o item.' }, 400);
    const unidade = String(c.unidade || 'un').slice(0, 20);
    const itemId = await db.rpc('vg_garantir_item', { p_nome: nome, p_categoria: 'outros', p_unidade: unidade });
    const linha = await db.update('vg_ingredientes', partes[1], {
      item_id: itemId,
      quantidade: Number(c.quantidade) || 0,
      unidade,
      alterado_por: quem,
      alterado_em: new Date().toISOString(),
    });
    return json(linha);
  }

  // Mudar uma refeição de horário: pratos, quem cozinha e observações vão para a outra.
  // Se a outra já tiver pratos, as duas trocam de lugar.
  if (partes[0] === 'mover' && metodo === 'POST') {
    const c = await request.json();
    const origem = String(c.origem || '');
    const destino = String(c.destino || '');
    if (!UUID.test(origem) || !UUID.test(destino) || origem === destino) return json({ erro: 'Escolha para onde mover.' }, 400);
    const refs = await db.get(`vg_refeicoes?select=id,cozinheiros,observacoes&id=in.(${origem},${destino})`);
    const a = refs.find((r) => r.id === origem);
    const b = refs.find((r) => r.id === destino);
    if (!a || !b) return json({ erro: 'Refeição não encontrada.' }, 404);
    const pratosB = await db.get(`vg_pratos?select=id&refeicao_id=eq.${destino}`);
    const agora = new Date().toISOString();
    const marca = { alterado_por: quem, alterado_em: agora };
    await db.updateOnde('vg_pratos', `refeicao_id=eq.${origem}`, { refeicao_id: destino, ...marca });
    if (pratosB.length) {
      await db.updateOnde('vg_pratos', `id=in.(${pratosB.map((p) => p.id).join(',')})`, { refeicao_id: origem, ...marca });
    }
    await db.update('vg_refeicoes', destino, { cozinheiros: a.cozinheiros || [], observacoes: a.observacoes, ...marca });
    await db.update('vg_refeicoes', origem, { cozinheiros: b.cozinheiros || [], observacoes: b.observacoes, ...marca });
    return json({ ok: true, trocou: pratosB.length > 0 });
  }

  // Copiar os pratos (com ingredientes) de uma refeição para outras; troca os pratos que já existiam lá
  if (partes[0] === 'copiar' && metodo === 'POST') {
    const c = await request.json();
    const origem = String(c.origem || '');
    const destinos = Array.isArray(c.destinos) ? c.destinos.map(String) : [];
    if (!UUID.test(origem) || !destinos.length || destinos.length > 20 || destinos.some((d) => !UUID.test(d) || d === origem)) {
      return json({ erro: 'Escolha para onde copiar.' }, 400);
    }
    const pratos = await db.get(`vg_pratos?select=*&refeicao_id=eq.${origem}&order=alterado_em`);
    if (!pratos.length) return json({ erro: 'Essa refeição ainda não tem pratos.' }, 400);
    const ings = await db.get(`vg_ingredientes?select=*&prato_id=in.(${pratos.map((p) => p.id).join(',')})`);
    const agora = new Date().toISOString();
    const novosPratos = [];
    const novosIngs = [];
    for (const d of destinos) {
      for (const p of pratos) {
        const id = crypto.randomUUID();
        novosPratos.push({ id, refeicao_id: d, nome: p.nome, observacoes: p.observacoes, alterado_por: quem, alterado_em: agora });
        for (const g of ings.filter((x) => x.prato_id === p.id)) {
          novosIngs.push({
            prato_id: id,
            item_id: g.item_id,
            quantidade: g.quantidade,
            unidade: g.unidade,
            observacao: g.observacao,
            alterado_por: quem,
            alterado_em: agora,
          });
        }
      }
    }
    await db.removeOnde('vg_pratos', `refeicao_id=in.(${destinos.join(',')})`);
    await db.insertMany('vg_pratos', novosPratos);
    if (novosIngs.length) await db.insertMany('vg_ingredientes', novosIngs);
    return json({ ok: true, copiados: destinos.length });
  }

  // Quem compra / situação de um item da lista (cria ou atualiza)
  if (partes[0] === 'compras' && partes[1] && metodo === 'PUT') {
    if (!UUID.test(partes[1])) return json({ erro: 'Item inválido.' }, 400);
    const c = escolhe(await request.json(), CAMPOS_COMPRAS);
    const linha = await db.upsert('vg_compras', {
      ...c,
      item_id: partes[1],
      alterado_por: quem,
      alterado_em: new Date().toISOString(),
    });
    return json(linha);
  }

  const def = TABELAS[partes[0]];
  if (!def) return json({ erro: 'Não encontrado.' }, 404);
  const id = partes[1];
  if (id && !UUID.test(id)) return json({ erro: 'Id inválido.' }, 400);

  if (metodo === 'POST' && !id) {
    const c = escolhe(await request.json(), def.campos);
    return json(await db.insert(def.tabela, { ...c, alterado_por: quem, alterado_em: new Date().toISOString() }));
  }
  if (metodo === 'PATCH' && id) {
    const c = escolhe(await request.json(), def.campos);
    return json(await db.update(def.tabela, id, { ...c, alterado_por: quem, alterado_em: new Date().toISOString() }));
  }
  if (metodo === 'DELETE' && id) {
    await db.remove(def.tabela, id);
    return json({ ok: true });
  }
  return json({ erro: 'Método não permitido.' }, 405);
}

function supabase(env) {
  const chave = env.SUPABASE_SERVICE_KEY;
  const base = `${env.SUPABASE_URL}/rest/v1/`;
  const headers = { apikey: chave, 'Content-Type': 'application/json' };
  if (chave.startsWith('eyJ')) headers.Authorization = `Bearer ${chave}`; // chave antiga (JWT)

  async function chama(caminho, opcoes = {}) {
    const r = await fetch(base + caminho, { ...opcoes, headers: { ...headers, ...(opcoes.headers || {}) } });
    const texto = await r.text();
    if (!r.ok) throw new Error(`Supabase ${r.status}: ${texto}`);
    return texto ? JSON.parse(texto) : null;
  }
  const volta = { Prefer: 'return=representation' };
  return {
    get: (q) => chama(q),
    insert: async (t, linha) => (await chama(t, { method: 'POST', body: JSON.stringify(linha), headers: volta }))[0],
    upsert: async (t, linha) =>
      (await chama(t, {
        method: 'POST',
        body: JSON.stringify(linha),
        headers: { Prefer: 'return=representation,resolution=merge-duplicates' },
      }))[0],
    update: async (t, id, linha) =>
      (await chama(`${t}?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(linha), headers: volta }))[0],
    remove: (t, id) => chama(`${t}?id=eq.${id}`, { method: 'DELETE' }),
    updateOnde: (t, filtro, linha) => chama(`${t}?${filtro}`, { method: 'PATCH', body: JSON.stringify(linha) }),
    removeOnde: (t, filtro) => chama(`${t}?${filtro}`, { method: 'DELETE' }),
    insertMany: (t, linhas) => chama(t, { method: 'POST', body: JSON.stringify(linhas) }),
    rpc: (fn, args) => chama(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) }),
  };
}

function escolhe(obj, campos) {
  const saida = {};
  for (const c of campos) if (obj && Object.prototype.hasOwnProperty.call(obj, c)) saida[c] = obj[c];
  return saida;
}

function limpaNome(v) {
  if (!v) return null;
  try {
    v = decodeURIComponent(v);
  } catch {}
  return String(v).replace(/[^\p{L}\p{N} .'-]/gu, '').slice(0, 40) || null;
}

async function chaveHmac(env) {
  // A assinatura depende da senha: trocar a senha derruba todas as sessões
  const segredo = `${env.SENHA_GRUPO}|${env.SUPABASE_SERVICE_KEY}`;
  return crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function assinar(texto, env) {
  const sig = await crypto.subtle.sign('HMAC', await chaveHmac(env), enc.encode(texto));
  return b64url(new Uint8Array(sig));
}

async function sessaoValida(request, env) {
  const cookies = request.headers.get('Cookie') || '';
  const m = cookies.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return false;
  const [expira, sig] = m[1].split('.');
  if (!expira || !sig || Number(expira) < Date.now()) return false;
  return igual(sig, await assinar(expira, env));
}

async function igual(a, b) {
  // comparação em tempo constante
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function json(dados, status = 200, extra = {}) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}
