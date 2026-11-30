# Deploy do Sistema Jhon IA na Vercel

Este pacote já contém todos os arquivos e configurações prontos para hospedar na **Vercel** (`vercel.json`, funções serverless `/api/*`, frontend React + Vite + Tailwind e regras do Firebase).

## 1. Variáveis de Ambiente na Vercel
No painel do projeto na Vercel (**Settings → Environment Variables**), adicione:

### Acesso & Segurança
- `ADMIN_ACCESS_PASSCODE`: senha master do painel **Raimundo Netto** (também aceita `JHON_ADMIN_PASSCODE`).
- `JHON_BANK_PASSCODE`: senha desejada para desbloquear o **Banco Jhon**.
- `SESSION_SECRET`: frase secreta longa e aleatória para assinatura dos tokens de sessão.
- `GOOGLE_MAPS_API_KEY`: sua chave do Google Maps Platform (Mapas + Places).

### Cluster Gemini + APIs Customizadas (Failover Automático & Multi-Robôs até 30 APIs)
- `GEMINI_API_KEY`: chave principal da API Gemini (Google AI Studio).
- `GEMINI_API_KEY_1` até `GEMINI_API_KEY_30` (ou `GEMINI_API_KEYS` separadas por vírgula): chaves extras Gemini com troca automática se alguma atingir limite.
- `CUSTOM_AI_API_KEY`: chave da API customizada principal.
- `CUSTOM_AI_MODEL`: modelo da API customizada (ex: `Net`).
- `CUSTOM_AI_API_URL`: endpoint principal (ex: `https://depapi-indol.vercel.app/api/v1/universal`).
- `CUSTOM_AI_API_URL_1` até `CUSTOM_AI_API_URL_10` (suporte aberto até `_30`): até 10+ URLs adicionais para failover e buscas paralelas.
- `CUSTOM_AI_API_KEY_1` até `CUSTOM_AI_API_KEY_30` e `CUSTOM_AI_MODEL_1` até `CUSTOM_AI_MODEL_30` (ou listas `CUSTOM_AI_API_URLS`, `CUSTOM_AI_API_KEYS`, `CUSTOM_AI_MODELS`): até 30 APIs operando juntas com a Gemini.

## 2. Como Publicar na Vercel

### Opção A — Pelo GitHub (Recomendado)
1. Extraia o arquivo `.zip` baixado do painel do administrador.
2. Envie a pasta para um repositório privado no seu GitHub.
3. Na Vercel, clique em **Add New → Project**, selecione o repositório e clique em **Deploy** (a Vercel detectará automaticamente o `vercel.json` com `npm run build` e pasta `dist`).

### Opção B — Direto pelo Terminal (Vercel CLI)
```bash
npm install
npm run build
npx vercel --prod
```

## 3. Firebase Auth (Domínio Autorizado — não precisa de DNS)
Não é necessário configurar DNS no Firebase para a Vercel. Após publicar na Vercel, copie apenas o endereço gerado (ex: `seu-projeto.vercel.app`) e adicione-o no projeto Firebase (`gen-lang-client-0545377423`) em:
**Firebase Console → Authentication → Settings → Authorized domains → Add domain**.
