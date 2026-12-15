# Viagem · Rio dos Cedros

Site para organizar a viagem de fim de ano (Casa Krueger, 28/12/2026 a 03/01/2027): cardápio por refeição, ingredientes para 8 pessoas, lista de compras automática com quem compra cada item e as informações da casa.

- HTML, CSS e JavaScript puros em `public/`, sem build.
- `src/worker.js`: Cloudflare Worker que serve o site e a API em `/api/*`. Só ele fala com o Supabase.
- `supabase/`: SQL das tabelas `vg_` (projeto do painel) e dados iniciais.

## Segredos no Cloudflare (Worker "viagem" > Settings > Variables and Secrets)

- `SENHA_GRUPO`: a senha que o grupo usa para entrar. Trocar a senha desconecta todo mundo.
- `SUPABASE_SERVICE_KEY`: a chave secreta do projeto do Supabase (Project Settings > API Keys > secret).

## Publicar

Conectar este repositório a um Worker no Cloudflare (Workers & Pages > Create > Import a repository). Depois disso, cada push na `main` publica o site.
