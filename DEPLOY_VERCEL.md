# Deploy do Sistema Jhon IA na Vercel

Este pacote já contém todos os arquivos e configurações prontos para hospedar na **Vercel** (`vercel.json`, funções serverless `/api/*`, frontend React + Vite + Tailwind e regras do Firebase).

## 1. Variáveis de Ambiente na Vercel
No painel do projeto na Vercel (**Settings → Environment Variables**), adicione:

- `GEMINI_API_KEY`: sua chave da API Gemini (Google AI Studio).
- `GOOGLE_MAPS_API_KEY`: sua chave do Google Maps Platform (Mapas + Places).
- `JHON_BANK_PASSCODE`: senha desejada para desbloquear o **Banco Jhon**.
- `JHON_ADMIN_PASSCODE`: senha master do painel **Raimundo Netto**.
- `SESSION_SECRET`: uma frase secreta longa e aleatória para assinatura dos tokens de sessão.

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

