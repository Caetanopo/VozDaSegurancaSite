# Publicação do novo site — Voz da Segurança · VS Studio

Servidor: **Windows 10 + IIS**. O site é um projeto ASP.NET 9 (`server/`) que serve o build do Astro (`web/`) e a API `/api/youtube/latest`.

---

## 0. Pré-requisitos no servidor (uma vez só)

1. **.NET 9 Hosting Bundle** (instala o "ASP.NET Core Module" do IIS)
   Baixe em <https://dotnet.microsoft.com/download/dotnet/9.0> → *Hosting Bundle*. Depois, num PowerShell como administrador:
   ```powershell
   iisreset
   ```
2. **Node.js 20+**: só é necessário se você for compilar o site no próprio servidor.

---

## 1. Gerar o pacote do site

Pode ser no seu PC ou no servidor:

```powershell
cd E:\Projetos\VozDaSegurancaSite\web
npm ci
npm run build
```
```powershell
cd E:\Projetos\VozDaSegurancaSite\server
dotnet publish -c Release -o C:\inetpub\vozdaseguranca
```

O `npm run build` gera o site em `server/wwwroot`, e o `dotnet publish` copia tudo (inclusive o `web.config` do IIS) para `C:\inetpub\vozdaseguranca`.
Se compilou no seu PC, copie a pasta `C:\inetpub\vozdaseguranca` inteira para o servidor.

---

## 2. Criar o site no IIS

1. Abra o **Gerenciador do IIS**.
2. **Pools de Aplicativos → Adicionar Pool**: nome `VozDaSeguranca`, versão do CLR **"Sem Código Gerenciado"**.
3. **Sites → Adicionar Site**:
   - Nome: `VozDaSeguranca`
   - Pool: `VozDaSeguranca`
   - Caminho físico: `C:\inetpub\vozdaseguranca`
   - Ligação: veja o passo 3 (endereço temporário).
4. Dê permissão de leitura na pasta para o pool:
   ```powershell
   icacls C:\inetpub\vozdaseguranca /grant "IIS AppPool\VozDaSeguranca:(OI)(CI)RX"
   ```

---

## 3. Endereço temporário para a apresentação (sem mexer no domínio atual)

O site atual continua no ar pelo GitHub Pages. Escolha **uma** opção:

### Opção A — pelo IP do servidor (mais rápida)
- Ligação do site no IIS: `http`, porta `80` (ou `8080` se a 80 estiver ocupada), nome do host **vazio**.
- Libere a porta no firewall do Windows (PowerShell como administrador):
  ```powershell
  New-NetFirewallRule -DisplayName "Site Voz da Seguranca" -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow
  ```
- Se o servidor está atrás de um roteador, redirecione a porta 80 do roteador para o IP interno do servidor.
- Acesse: `http://IP-PUBLICO-DO-SERVIDOR/`

### Opção B — subdomínio `novo.vozdaseguranca.com.br`
- No painel de DNS do domínio (Registro.br, Cloudflare ou onde ele estiver), crie um registro:
  `A` · nome `novo` · valor `IP-PUBLICO-DO-SERVIDOR` · TTL 300
- Ligação no IIS: `http`, porta 80, nome do host `novo.vozdaseguranca.com.br`.
- Costuma funcionar em poucos minutos. O domínio principal não é afetado.

**Teste rápido** (troque pelo seu endereço):
- `http://ENDERECO/` (português), `http://ENDERECO/es/` e `http://ENDERECO/en/` (inglês)
- `http://ENDERECO/api/youtube/latest` → `204` sem chave do YouTube; JSON com a chave.

---

## 4. Chave do YouTube (opcional, para mostrar "Ao vivo agora")

Sem a chave, o site funciona normalmente e o player mostra os vídeos mais recentes do canal.
Com ela, aparece a transmissão mais recente com título e o selo **AO VIVO AGORA** durante as lives.

1. **Importante:** a chave antiga estava exposta no código do site antigo. No [Google Cloud Console](https://console.cloud.google.com/apis/credentials), **exclua-a ou gere outra**.
2. Na chave nova, configure:
   - *Restrições de API*: somente **YouTube Data API v3**
   - *Restrições de aplicativo*: **Endereços IP** → IP público do servidor
3. No servidor, crie o arquivo `C:\inetpub\vozdaseguranca\appsettings.Production.json` (ele **não** vai para o Git):
   ```json
   { "YouTube": { "ApiKey": "COLE_A_CHAVE_AQUI" } }
   ```
4. Reinicie o site no IIS.

Prioridade igual à do site antigo: **live ao vivo agora → última live encerrada → último vídeo longo** (Shorts ficam de fora).
O servidor consulta o YouTube no máximo a cada 2 minutos (1 min durante uma live), gastando 2 unidades por consulta
— cerca de 1.500 unidades por dia, bem abaixo da cota grátis de 10.000. (O site antigo gastava até 300 unidades
por visitante, porque usava a busca do YouTube direto no navegador.)

## Vídeo de fundo do topo (opcional)

Coloque um MP4 curto e leve em `web/public/media/hero.mp4` e rode o build: o topo passa a usar o vídeo
(tocado pela placa de vídeo, sem pesar). Sem o arquivo, o topo usa a imagem do filme do drone.

---

## 5. HTTPS gratuito (Let's Encrypt)

1. Baixe o **win-acme** em <https://www.win-acme.com/> e extraia (ex.: `C:\win-acme`).
2. Execute `wacs.exe` como administrador → **N** (novo certificado) → escolha o site `VozDaSeguranca` → confirme os nomes de host.
3. O win-acme cria o certificado, a ligação HTTPS (porta 443) e a renovação automática.
   Libere também a porta 443 no firewall e no roteador.

> Para o HTTPS, o nome do host (ex.: `novo.vozdaseguranca.com.br`) já precisa apontar para o servidor. Pelo IP puro (opção A) não há certificado.

---

## 6. Virar o domínio principal para o novo site (depois da aprovação)

Hoje `vozdaseguranca.com.br` aponta para o **GitHub Pages**.

1. **Na véspera (opcional):** baixe o TTL dos registros DNS para 300 segundos.
2. **No IIS**, adicione as ligações `vozdaseguranca.com.br` e `www.vozdaseguranca.com.br` (porta 80).
3. **No DNS do domínio:**
   - Apague os registros `A` do GitHub (`185.199.108.153`, `185.199.109.153`, `185.199.110.153` e `185.199.111.153`).
   - Crie `A` · nome `@` (raiz) · valor `IP-PUBLICO-DO-SERVIDOR`.
   - Para o `www`, crie (ou altere) `CNAME` · `www` · `vozdaseguranca.com.br`.
4. **No GitHub** (repositório → *Settings → Pages*): remova o domínio personalizado ou desative o Pages, para os dois não disputarem o domínio.
5. Rode o **win-acme** de novo para os dois nomes (`vozdaseguranca.com.br` e `www`).
6. Teste em `https://vozdaseguranca.com.br`.

**Para voltar atrás:** recoloque os 4 registros `A` do GitHub e o domínio personalizado no Pages.

---

## 7. Atualizar o site depois

```powershell
cd E:\Projetos\VozDaSegurancaSite\web
npm run build
```
```powershell
cd ..\server
dotnet publish -c Release -o C:\inetpub\vozdaseguranca
```

Se o IIS travar arquivos durante a cópia, pare o site antes (ou crie um `app_offline.htm` na pasta) e inicie de novo depois.

### Onde editar o conteúdo
| O quê | Arquivo |
|---|---|
| Textos nos 3 idiomas | `web/src/i18n/ui.ts` |
| Patrocinadores, apoio institucional, programas, equipe, galeria | `web/src/data/content.ts` (logos em `web/src/assets/`) |
| WhatsApp, e-mail, endereço, rádio, YouTube, Google Analytics (`gaId`) | `web/src/config.ts` |
| Estúdio 3D (câmera, luzes, paradas do tour) | `web/src/scripts/studio3d.ts` |

Para desenvolver localmente: `npm run dev` dentro de `web/` (abre em `http://localhost:4321`).
