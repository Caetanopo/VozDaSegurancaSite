# Publicar o novo site no Cloudflare Pages (grátis)

Domínio: **vozdaseguranca.com.br** · Repositório: `Caetanopo/VozDaSegurancaSite` · Branch: `novo-site`

Os nomes de botões do painel da Cloudflare mudam de vez em quando. Se algo estiver um pouco diferente, procure o nome mais parecido.

**O site antigo continua no ar até a Parte 4.** As partes 1 a 3 não afetam ninguém.

---

## Antes de começar

Tenha em mãos:
- login do **GitHub** (conta `Caetanopo`);
- login do **Registro.br** de quem administra o domínio;
- acesso ao e-mail da empresa, para testá-lo no final.

### O que funciona nesta publicação
Tudo, menos uma coisa: o servidor .NET não roda na Cloudflare. Por isso o quadro do YouTube mostra os **vídeos recentes do canal**, sem destacar a live e sem o selo "AO VIVO". Para ter isso, é preciso criar uma Cloudflare Function (veja "Extra" no final).

---

## Parte 1 — Enviar o site novo para o GitHub

No PowerShell, um comando por vez:

```powershell
cd E:\Projetos\VozDaSegurancaSite
```
```powershell
git add -A web index.html PUBLICACAO.md PUBLICACAO-CLOUDFLARE.md
```
```powershell
git commit -m "novo site: fotos, estúdio 3D, telefone, rota no mapa"
```
```powershell
git push origin novo-site
```

- A pasta `Imagens/` fica **de fora** de propósito: as fotos originais são muito pesadas, e o site já tem as cópias que usa dentro de `web/`.
- **Não** junte (merge) com a `master` agora: o site antigo continua publicado à parte. Confirme em GitHub → *Settings → Pages* qual branch está no ar (o esperado é a `master`).

---

## Parte 2 — Criar o projeto na Cloudflare

1. Crie a conta em <https://dash.cloudflare.com/sign-up> e confirme o e-mail. Use um e-mail que **não** dependa deste domínio (um Gmail, por exemplo), para não perder o acesso se o e-mail do domínio falhar.
2. Ative a verificação em duas etapas no perfil.
3. Menu **Workers & Pages → Create application → Pages → Connect to Git**.
   - Se a tela abrir o assistente de *Workers* (pedindo um comando `wrangler deploy`), procure o link para continuar com **Pages**.
4. Autorize o GitHub e libere **somente** o repositório `VozDaSegurancaSite`.
5. Preencha:

| Campo | Valor |
|---|---|
| Project name | `vozdaseguranca` |
| Production branch | `novo-site` |
| Framework preset | `None` |
| Build command | `cd web && npm ci && npm run build` |
| Build output directory | `server/wwwroot` |
| Root directory | *(deixe vazio)* |

6. Em **Environment variables**, adicione:

| Nome | Valor |
|---|---|
| `NODE_VERSION` | `22` |

7. Clique em **Save and Deploy** e espere a montagem terminar.

---

## Parte 3 — Testar no endereço provisório

A Cloudflare mostra um endereço terminado em `.pages.dev`.

Confira no celular e no computador:
- [ ] Português (`/`), espanhol (`/es/`) e inglês (`/en/`)
- [ ] Tour 3D rolando sem travar
- [ ] Rádio ao vivo tocando
- [ ] Botões do WhatsApp indo para (54) 98109-2731
- [ ] Formulário abrindo o WhatsApp com a mensagem
- [ ] Mapa e botão "Traçar rota até o estúdio"
- [ ] Fotos da galeria e logos dos patrocinadores

**Só siga adiante com tudo aprovado.**

---

## Parte 4 — Apontar o domínio

> ⚠️ O e-mail da empresa também depende deste DNS. Faça com calma, de preferência à noite ou no fim de semana.

### 4.1 Anotar o DNS atual

No Registro.br, abra o domínio → **DNS** (zona) e **tire um print de todos os registros**. Consulta pública feita em 02/12/2026:

| Tipo | Nome | Valor | Para que serve |
|---|---|---|---|
| A | `@` | `185.199.108.153` | site antigo |
| A | `@` | `185.199.109.153` | site antigo |
| A | `@` | `185.199.110.153` | site antigo |
| A | `@` | `185.199.111.153` | site antigo |
| CNAME | `www` | `caetanopo.github.io` | site antigo |
| MX | `@` | `smtp.google.com` (prioridade 1) | **e-mail** |
| TXT | `@` | `v=spf1 include:_spf.google.com ~all` | **e-mail** |
| TXT | `google._domainkey` | `v=DKIM1; k=rsa; p=...` (texto longo, copie inteiro) | **e-mail** |

A consulta pública não lista subdomínios desconhecidos. **O que aparecer no print e não estiver na tabela também precisa ser copiado.**

### 4.2 Adicionar o domínio na Cloudflare

1. No painel: **Add a domain** (ou *Onboard a domain*) → `vozdaseguranca.com.br` → plano **Free**.
2. A Cloudflare tenta importar os registros. **Compare um por um** com o print e crie os que faltarem, em especial o `google._domainkey`.
3. Deixe os registros `A` e `www` como **DNS only** (nuvem cinza) por enquanto, para o site antigo seguir funcionando durante a troca.
4. **Não** ative o *Email Routing* da Cloudflare: ele substitui os registros do Google.
5. Anote os **dois nameservers** que a Cloudflare mostrar.

### 4.3 Trocar os servidores DNS no Registro.br

**Atenção ao DNSSEC:** o domínio está com DNSSEC ativo (registro DS). Se o DS antigo continuar depois da troca, **o site e o e-mail param de funcionar**.

1. Registro.br → domínio → **Alterar servidores DNS**.
2. Coloque os dois nameservers da Cloudflare.
3. Deixe **vazios** os campos de **DS / DNSSEC**. Salve.
4. Confira no PowerShell. O resultado não pode mais trazer `KeyTag`:

```powershell
Resolve-DnsName vozdaseguranca.com.br -Type DS -Server 1.1.1.1
```

Como o DS antigo fica um tempo em memória nos provedores, pode haver algumas horas de instabilidade para parte das pessoas. A propagação pode levar até 48 h.

5. Espere a Cloudflare marcar o domínio como **Active** (ela avisa por e-mail).
6. **Teste o e-mail:** envie de um Gmail para `vozdaseguranca@vozdaseguranca.com.br` e responda.

### 4.4 Ligar o domínio ao site novo

1. **Workers & Pages → vozdaseguranca → Custom domains → Set up a custom domain**.
2. Adicione `vozdaseguranca.com.br`. Aceite a troca dos registros. Se reclamar de registro existente, apague **somente** os 4 registros `A` do GitHub e tente de novo.
3. Repita para `www.vozdaseguranca.com.br` (apague o `CNAME` antigo do `www` se for pedido).
4. **Não toque** nos registros MX e TXT.
5. Aguarde ficar **Active**. O HTTPS é criado sozinho.

### 4.5 Ajustes finais

- **SSL/TLS → Edge Certificates:** ligue **Always Use HTTPS**.
- **Speed → Optimization:** deixe o **Rocket Loader** desligado (pode quebrar o 3D).
- GitHub → *Settings → Pages*: remova o domínio personalizado do site antigo.
- Depois de uns dias estável: ligue o **DNSSEC** em *DNS → Settings* na Cloudflare e cadastre no Registro.br o DS que ela gerar.

---

## Se algo der errado

| Problema | O que fazer |
|---|---|
| Build falhou | Abra o log do deploy. Confira o comando, a pasta de saída e o `NODE_VERSION`. |
| Build não achou um arquivo | O arquivo não foi enviado ao GitHub. Repita a Parte 1. |
| Domínio preso em "Pending/Verifying" | Sobrou registro antigo em `@` ou `www`, ou o DNS ainda está propagando. |
| E-mail parou | Confira MX, SPF e DKIM na Cloudflare, e se o DS sumiu (4.3). |
| Voltar para o site antigo | Na Cloudflare, remova os Custom domains, recrie os 4 `A` e o `CNAME www` (nuvem cinza) e recoloque o domínio no GitHub Pages. |

---

## Atualizar o site depois

Faça o commit e o `git push origin novo-site`. A Cloudflare publica sozinha. Em *Deployments* dá para voltar a uma versão anterior.

---

## Segurança: chave antiga do YouTube

Há uma chave de API do Google escrita no `index.html` do site antigo, visível para qualquer pessoa e guardada no histórico do Git. No [Google Cloud Console](https://console.cloud.google.com/apis/credentials), **exclua essa chave** (o site novo na Cloudflare não precisa dela). Faça isso depois que o site antigo sair do ar, para o vídeo dele não parar antes.

---

## Extra (opcional): "AO VIVO" automático

É preciso criar o arquivo `functions/api/youtube/latest.js` (versão em JavaScript do que o `server/Program.cs` faz). **Esse arquivo ainda não existe.** Depois de criado:

1. Gere uma chave nova do YouTube, restrita à **YouTube Data API v3**.
2. No projeto da Cloudflare: **Settings → Variables and Secrets** → adicione o segredo com o nome que o arquivo usar.
3. Faça um novo deploy.

A chave fica guardada na Cloudflare e nunca vai para o Git.
