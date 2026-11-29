import type { AdminConfig, PublishedSite } from '../types/hologram';

export interface SiteTemplateDefinition {
  id: string;
  name: string;
  category: 'PDV & Vendas' | 'RH & Ponto' | 'Folha & Fiscal' | 'Sites & Lojas' | 'Operacional';
  description: string;
  badge: string;
  defaultConfig: AdminConfig;
  buildHtml: (cfg: AdminConfig) => string;
}

export interface ManagementOption {
  id: string;
  domain:
    | 'PDV & Frente de Caixa'
    | 'Fechamento de Horário & Ponto'
    | 'Folha de Pagamento & Encargos'
    | 'Estoque & Compras'
    | 'Financeiro & Fiscal'
    | 'CRM, Agenda & Site';
  label: string;
  code: string;
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeColor(hex: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#38bdf8';
}

const DOMAIN_MODULES: Array<{
  domain: ManagementOption['domain'];
  items: string[];
}> = [
  {
    domain: 'PDV & Frente de Caixa',
    items: [
      'Abertura e Fechamento de Caixa',
      'Sangria e Suprimento Auditado',
      'Leitor de Código de Barras EAN-13',
      'Pagamento Instantâneo PIX QR',
      'Emissão de Cupom NFC-e / SAT',
      'Teclado Rápido de Balcão',
      'Desconto Autorizado por Senha',
      'Troca, Devolução e Vale-Crédito',
      'Múltiplas Formas de Pagamento',
      'Comanda Eletrônica de Mesas',
      'Delivery e Taxa por Bairro',
      'Balcão Express Sem Cadastro',
      'Venda Fiado / Crediário Próprio',
      'Integração com Balança Toledo',
      'Fechamento Cego por Operador',
      'Quebra de Caixa Automática',
    ],
  },
  {
    domain: 'Fechamento de Horário & Ponto',
    items: [
      'Batida de Ponto por Foto / GPS',
      'Cálculo de Hora Extra 50% e 100%',
      'Adicional Noturno 20% + Redução',
      'Banco de Horas Mensal e Semestral',
      'Controle de Intervalo Intrajornada',
      'Escala 12x36, 6x1 e 5x2',
      'Fechamento de Cartão Ponto PDF',
      'Abono de Atestado Médico',
      'Alerta de Atrasos e Faltas',
      'Espelho de Ponto Assinável',
      'DSR sobre Horas Extras',
      'Feriados Municipais e Estaduais',
      'Tolerância CLT Art. 58 (5/10 min)',
      'Relatório de Absenteísmo',
      'Plantão e Sobreaviso Técnico',
      'Exportação AFD / Portaria 671',
    ],
  },
  {
    domain: 'Folha de Pagamento & Encargos',
    items: [
      'Cálculo Automático de INSS Progressivo',
      'Cálculo Automático de IRRF + Deduções',
      'Guia de FGTS 8% e Provisões',
      'Geração de Holerite Mensal',
      'Adiantamento Quinzenal (40%)',
      'Férias Proporcionais + 1/3 Constitucional',
      '13º Salário 1ª e 2ª Parcelas',
      'Comissões sobre Metas de Venda',
      'Vale-Transporte (Desconto 6%)',
      'Vale-Alimentação e Refeição PAT',
      'Simulador de Rescisão CLT',
      'Aviso Prévio Indenizado/Trabalhado',
      'Insalubridade (10/20/40%) e Periculosidade',
      'Salário-Família por Dependente',
      'Custo Total do Colaborador (Encargos)',
      'Lote de Pagamento Bancário CNAB',
    ],
  },
  {
    domain: 'Estoque & Compras',
    items: [
      'Curva ABC de Giro de Produtos',
      'Alerta de Estoque Mínimo',
      'Controle de Lote e Validade',
      'Entrada de Nota XML NF-e',
      'Grade de Tamanho e Cor',
      'Inventário Rotativo por Celular',
      'Transferência Entre Filiais',
      'Ficha Técnica de Produção',
      'Cotação com 3 Fornecedores',
      'Ordem de Compra Automática',
      'Etiquetas Térmicas de Preço',
      'Perdas, Quebras e Consumo Interno',
      'Kits e Combos Promocionais',
      'Tabela de Preço Atacado/Varejo',
      'Custo Médio Ponderado',
      'Rastreio por Número de Série',
    ],
  },
  {
    domain: 'Financeiro & Fiscal',
    items: [
      'DRE Gerencial em Tempo Real',
      'Fluxo de Caixa Diário Projetado',
      'Contas a Pagar e Receber',
      'Conciliação Bancária OFX',
      'Boleto Registrado e Cobrança',
      'Centro de Custos por Setor',
      'Rateio de Despesas Fixas',
      'Previsão de Ponto de Equilíbrio',
      'Apuração Simples Nacional DAS',
      'Controle de Cartões e Taxas MDR',
      'Orçamento Anual vs Realizado',
      'Recibos Digitais Numerados',
      'Alerta de Inadimplência WhatsApp',
      'Margem de Contribuição por Item',
      'Livro Caixa Livro-Razão',
      'Exportação Contábil Mensal',
    ],
  },
  {
    domain: 'CRM, Agenda & Site',
    items: [
      'Catálogo Online com Pedido WhatsApp',
      'Agendamento de Horários por Profissional',
      'Funil de Vendas Kanban',
      'Checkout Transparente com Link',
      'Landing Page de Alta Conversão',
      'Portal do Cliente com Login',
      'Programa de Fidelidade Cashback',
      'Pesquisa de Satisfação NPS',
      'Orçamento Online Aprovável',
      'Galeria Portfólio Responsiva',
      'Blog Institucional Otimizado SEO',
      'Captura de Leads e Formulário',
      'Integração Botão Flutuante WhatsApp',
      'Painel de Metas da Equipe',
      'Cupons de Desconto Sazonais',
      'Certificado e Garantia Digital',
    ],
  },
];

export const SECTOR_TEMPLATES = [
  'Varejo & Supermercado',
  'Restaurante, Bar & Delivery',
  'Clínica, Saúde & Estética',
  'Moda, Calçados & Acessórios',
  'Oficina Mecânica & Autopeças',
  'Escritório Contábil & Advocacia',
  'Construção, Elétrica & Ferragens',
  'Academia, Cross & Personal',
  'Agência Digital & Serviços',
  'Indústria, Marcenaria & Fábrica',
  'Farmácia & Drogaria',
  'Pet Shop & Veterinária',
  'Salão, Barbearia & Spa',
  'Distribuidora & Atacado',
  'Logística, Frota & Transportes',
  'Escola, Cursos & Mentorias',
  'Imobiliária & Condomínios',
  'Hotelaria & Pousadas',
  'E-commerce & Dropshipping',
  'Empresarial Multi-Lojas',
];

export const VISUAL_THEMES = [
  { id: 'dark-neon', label: 'Cósmico Escuro', color: '#38bdf8' },
  { id: 'emerald-pro', label: 'Esmeralda Executivo', color: '#10b981' },
  { id: 'indigo-corp', label: 'Índigo Corporativo', color: '#6366f1' },
  { id: 'amber-retail', label: 'Âmbar Varejo', color: '#f59e0b' },
  { id: 'rose-studio', label: 'Rubi Editorial', color: '#f43f5e' },
];

export const MANAGEMENT_OPTIONS: ManagementOption[] = DOMAIN_MODULES.flatMap(
  (group, gIdx) =>
    group.items.map((label, iIdx) => ({
      id: `mod_${gIdx + 1}_${iIdx + 1}`,
      domain: group.domain,
      label,
      code: `MOD-${String(gIdx + 1).padStart(2, '0')}${String(iIdx + 1).padStart(2, '0')}`,
    })),
);

// 20 setores × 96 módulos × 6 combinações de operação/tema = 11.520 combinações gerenciais configuráveis
export const TOTAL_MANAGEMENT_COMBINATIONS =
  SECTOR_TEMPLATES.length * MANAGEMENT_OPTIONS.length * 6;

function buildBaseShell(
  cfg: AdminConfig,
  bodyContent: string,
  extraScript = '',
): string {
  const accent = sanitizeColor(cfg.primaryColor);
  const business = escapeHtml(cfg.businessName || 'Sistema Corporativo');
  const headline = escapeHtml(cfg.headline || business);
  const subheadline = escapeHtml(
    cfg.subheadline || 'Operação integrada em tempo real',
  );
  const contact = escapeHtml(cfg.contactInfo || '(11) 99999-0000');
  const footer = escapeHtml(
    cfg.footerText || `${business} • Gerado com Inteligência Holográfica`,
  );
  const modulesHtml = (cfg.modules ?? [])
    .map(
      (m) =>
        `<span class="mod-chip">${escapeHtml(m)}</span>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${business} — ${headline}</title>
<style>
  :root { --accent: ${accent}; --bg: #070b14; --card: #0e1526; --border: rgba(255,255,255,0.1); --text: #f1f5f9; --muted: #94a3b8; }
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  body { background: radial-gradient(circle at top right, rgba(56,189,248,0.08), transparent 45%), var(--bg); color: var(--text); min-height: 100vh; display: flex; flex-direction: column; }
  header { padding: 18px 24px; border-bottom: 1px solid var(--border); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; background: rgba(7,11,20,0.9); backdrop-filter: blur(12px); position: sticky; top: 0; z-index: 20; }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 1.05rem; letter-spacing: 0.02em; }
  .brand-dot { width: 10px; height: 10px; border-radius: 999px; background: var(--accent); box-shadow: 0 0 12px var(--accent); }
  .contact-tag { font-size: 0.82rem; color: var(--muted); border: 1px solid var(--border); padding: 6px 12px; border-radius: 8px; }
  main { width: 100%; max-width: 1180px; margin: 0 auto; padding: 24px 20px 48px; flex: 1; display: flex; flex-direction: column; gap: 22px; }
  .hero { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 24px; display: flex; flex-direction: column; gap: 10px; }
  .hero h1 { font-size: clamp(1.35rem, 3vw, 2rem); line-height: 1.2; color: #fff; }
  .hero p { color: var(--muted); font-size: 0.95rem; max-width: 68ch; line-height: 1.5; }
  .mods-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
  .mod-chip { font-size: 0.75rem; padding: 4px 10px; border-radius: 6px; background: rgba(255,255,255,0.05); border: 1px solid var(--border); color: #e2e8f0; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 18px; display: flex; flex-direction: column; gap: 10px; }
  .card h2, .card h3 { font-size: 0.98rem; font-weight: 600; color: #fff; }
  .kpi { font-size: 1.55rem; font-weight: 700; color: var(--accent); }
  .btn { cursor: pointer; background: var(--accent); color: #04101a; font-weight: 600; border: none; border-radius: 8px; padding: 10px 16px; font-size: 0.88rem; transition: opacity .15s; }
  .btn:hover { opacity: 0.9; }
  .btn-ghost { cursor: pointer; background: rgba(255,255,255,0.06); color: #e2e8f0; border: 1px solid var(--border); border-radius: 8px; padding: 8px 12px; font-size: 0.84rem; }
  input, select { background: #070b14; color: #fff; border: 1px solid var(--border); border-radius: 8px; padding: 9px 12px; font-size: 0.88rem; width: 100%; }
  table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
  th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); }
  th { color: var(--muted); font-weight: 500; font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.04em; }
  footer { padding: 18px 24px; border-top: 1px solid var(--border); text-align: center; font-size: 0.8rem; color: var(--muted); }
</style>
</head>
<body>
<!-- ADMIN_META:${JSON.stringify(cfg).replace(/-->/g, '')} -->
<header>
  <div class="brand"><span class="brand-dot"></span><span id="adm-business">${business}</span></div>
  <div class="contact-tag" id="adm-contact">${contact}</div>
</header>
<main>
  <section class="hero">
    <h1 id="adm-headline">${headline}</h1>
    <p id="adm-subheadline">${subheadline}</p>
    ${modulesHtml ? `<div class="mods-row" id="adm-modules">${modulesHtml}</div>` : '<div class="mods-row" id="adm-modules"></div>'}
  </section>
  ${bodyContent}
</main>
<footer id="adm-footer">${footer}</footer>
${extraScript ? `<script>${extraScript}</script>` : ''}
</body>
</html>`;
}

export const SITE_TEMPLATES: SiteTemplateDefinition[] = [
  {
    id: 'pdv-frente-caixa',
    name: 'PDV Frente de Caixa Completo',
    category: 'PDV & Vendas',
    badge: 'PDV + PIX + NFC-e',
    description:
      'Terminal de vendas rápido com leitor de código, carrinho em tempo real, cálculo de troco, PIX, sangria e fechamento de caixa.',
    defaultConfig: {
      businessName: 'Mercado & Empório Central',
      headline: 'PDV Frente de Caixa Inteligente',
      subheadline: 'Registre vendas, calcule troco instantâneo, emita recibo e feche o caixa com precisão.',
      primaryColor: '#38bdf8',
      contactInfo: 'Caixa 01 • Operador Ativo',
      footerText: 'PDV Integrado • Controle Fiscal e Estoque em Tempo Real',
      modules: [
        'Abertura e Fechamento de Caixa',
        'Pagamento Instantâneo PIX QR',
        'Sangria e Suprimento Auditado',
        'Fechamento Cego por Operador',
      ],
    },
    buildHtml: (cfg) =>
      buildBaseShell(
        cfg,
        `<div class="grid">
          <div class="card"><h3>Total Vendido Hoje</h3><div class="kpi" id="pdv-total-day">R$ 0,00</div><span style="color:var(--muted);font-size:0.8rem" id="pdv-count">0 vendas concluídas</span></div>
          <div class="card"><h3>Saldo em Caixa</h3><div class="kpi" id="pdv-cash-bal">R$ 300,00</div><span style="color:var(--muted);font-size:0.8rem">Fundo inicial R$ 300,00</span></div>
          <div class="card"><h3>Ticket Médio</h3><div class="kpi" id="pdv-ticket">R$ 0,00</div><span style="color:var(--muted);font-size:0.8rem">Atualizado a cada cupom</span></div>
        </div>
        <div class="grid" style="grid-template-columns: 1.3fr 1fr;">
          <div class="card">
            <h2>Catálogo Rápido (Clique para lançar)</h2>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px" id="pdv-catalog"></div>
            <div style="display:flex;gap:8px;margin-top:8px">
              <input id="custom-name" placeholder="Produto avulso..." />
              <input id="custom-price" type="number" step="0.01" placeholder="R$ 0,00" style="max-width:120px" />
              <button class="btn" onclick="addCustomItem()">Lançar</button>
            </div>
          </div>
          <div class="card">
            <h2>Cupom Atual</h2>
            <div id="cart-items" style="display:flex;flex-direction:column;gap:8px;min-height:140px;font-size:0.88rem"></div>
            <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;justify-content:space-between;font-weight:700;font-size:1.1rem">
              <span>Total</span><span id="cart-total">R$ 0,00</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <select id="pay-method"><option>PIX</option><option>Cartão Crédito</option><option>Cartão Débito</option><option>Dinheiro</option></select>
              <input id="pay-received" type="number" step="0.01" placeholder="Valor recebido R$" oninput="updateChange()" />
            </div>
            <div id="change-label" style="font-size:0.82rem;color:var(--accent)">Troco: R$ 0,00</div>
            <button class="btn" onclick="finishSale()">Finalizar Venda & Emitir Cupom</button>
          </div>
        </div>`,
        `const items=[{n:'Café Especial 500g',p:24.9},{n:'Combo Lanche + Suco',p:32.0},{n:'Água Mineral 500ml',p:4.5},{n:'Kit Higiene Diária',p:45.0},{n:'Energético 473ml',p:12.5},{n:'Pão Artesanal',p:16.0}];
        let cart=[]; let totalDay=0; let salesCount=0; let cashBalance=300;
        const fmt=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
        function renderCatalog(){document.getElementById('pdv-catalog').innerHTML=items.map((it,i)=>\`<button class="btn-ghost" style="text-align:left" onclick="addCart(\${i})"><strong>\${it.n}</strong><br><span style="color:var(--accent)">\${fmt(it.p)}</span></button>\`).join('');}
        window.addCart=i=>{cart.push(items[i]);renderCart();};
        window.addCustomItem=()=>{const n=document.getElementById('custom-name').value.trim();const p=parseFloat(document.getElementById('custom-price').value);if(!n||isNaN(p)||p<=0)return;cart.push({n,p});document.getElementById('custom-name').value='';document.getElementById('custom-price').value='';renderCart();};
        window.removeCart=i=>{cart.splice(i,1);renderCart();};
        function renderCart(){const sum=cart.reduce((a,b)=>a+b.p,0);document.getElementById('cart-items').innerHTML=cart.length?cart.map((c,i)=>\`<div style="display:flex;justify-content:space-between;align-items:center"><span>\${c.n}</span><span>\${fmt(c.p)} <button class="btn-ghost" style="padding:2px 6px;margin-left:6px" onclick="removeCart(\${i})">x</button></span></div>\`).join(''):'<span style="color:var(--muted)">Nenhum item no cupom.</span>';document.getElementById('cart-total').textContent=fmt(sum);updateChange();}
        window.updateChange=()=>{const sum=cart.reduce((a,b)=>a+b.p,0);const rec=parseFloat(document.getElementById('pay-received').value)||0;const ch=Math.max(0,rec-sum);document.getElementById('change-label').textContent='Troco: '+fmt(ch);};
        window.finishSale=()=>{const sum=cart.reduce((a,b)=>a+b.p,0);if(sum<=0)return;totalDay+=sum;salesCount+=1;if(document.getElementById('pay-method').value==='Dinheiro')cashBalance+=sum;cart=[];document.getElementById('pay-received').value='';document.getElementById('pdv-total-day').textContent=fmt(totalDay);document.getElementById('pdv-count').textContent=salesCount+' vendas concluídas';document.getElementById('pdv-cash-bal').textContent=fmt(cashBalance);document.getElementById('pdv-ticket').textContent=fmt(totalDay/salesCount);renderCart();};
        renderCatalog();renderCart();`,
      ),
  },
  {
    id: 'ponto-fechamento-horario',
    name: 'Fechamento de Horário & Banco de Horas',
    category: 'RH & Ponto',
    badge: 'Ponto CLT + Extras',
    description:
      'Sistema de controle de jornada, batida de ponto, cálculo automático de horas normais, extras 50%/100%, adicional noturno e fechamento mensal.',
    defaultConfig: {
      businessName: 'RH & Ponto Corporativo',
      headline: 'Fechamento de Horário & Ponto Digital',
      subheadline: 'Apuração automática de jornada, horas extras, banco de horas e espelho de ponto por colaborador.',
      primaryColor: '#10b981',
      contactInfo: 'Departamento Pessoal • Portaria 671',
      footerText: 'Controle de Jornada e Fechamento de Horário',
      modules: [
        'Cálculo de Hora Extra 50% e 100%',
        'Banco de Horas Mensal e Semestral',
        'Adicional Noturno 20% + Redução',
        'Fechamento de Cartão Ponto PDF',
      ],
    },
    buildHtml: (cfg) =>
      buildBaseShell(
        cfg,
        `<div class="grid">
          <div class="card"><h3>Horas Trabalhadas</h3><div class="kpi" id="kpi-worked">08h 00m</div><span style="color:var(--muted);font-size:0.8rem">Jornada padrão diária</span></div>
          <div class="card"><h3>Banco / Extras 50%</h3><div class="kpi" id="kpi-extra">+00h 00m</div><span style="color:var(--muted);font-size:0.8rem">Saldo apurado no fechamento</span></div>
          <div class="card"><h3>Registros no Espelho</h3><div class="kpi" id="kpi-entries">2</div><span style="color:var(--muted);font-size:0.8rem">Competência atual</span></div>
        </div>
        <div class="card">
          <h2>Lançar & Fechar Horário do Colaborador</h2>
          <div class="grid">
            <div><label style="font-size:0.78rem;color:var(--muted)">Colaborador</label><input id="emp-name" value="Ana Beatriz Silva" /></div>
            <div><label style="font-size:0.78rem;color:var(--muted)">Entrada</label><input id="t-in" type="time" value="08:00" /></div>
            <div><label style="font-size:0.78rem;color:var(--muted)">Almoço (Saída / Volta)</label><div style="display:flex;gap:6px"><input id="t-l1" type="time" value="12:00" /><input id="t-l2" type="time" value="13:00" /></div></div>
            <div><label style="font-size:0.78rem;color:var(--muted)">Saída</label><input id="t-out" type="time" value="18:15" /></div>
          </div>
          <div style="margin-top:8px"><button class="btn" onclick="calcPonto()">Registrar e Calcular Fechamento</button></div>
        </div>
        <div class="card">
          <h2>Espelho de Ponto Apurado</h2>
          <table><thead><tr><th>Colaborador</th><th>Jornada</th><th>Total Líquido</th><th>Extras (+8h)</th></tr></thead><tbody id="ponto-rows"></tbody></table>
        </div>`,
        `const logs=[{name:'Carlos Eduardo',span:'08:00 - 12:00 / 13:00 - 17:00',worked:480,extra:0},{name:'Mariana Costa',span:'07:55 - 12:00 / 13:00 - 18:25',worked:570,extra:90}];
        const toMin=t=>{const[h,m]=t.split(':').map(Number);return (h||0)*60+(m||0);};
        const fmtM=m=>{const s=m<0?'-':'';const a=Math.abs(m);return s+String(Math.floor(a/60)).padStart(2,'0')+'h '+String(a%60).padStart(2,'0')+'m';};
        function render(){const tw=logs.reduce((a,b)=>a+b.worked,0);const te=logs.reduce((a,b)=>a+b.extra,0);document.getElementById('kpi-worked').textContent=fmtM(tw);document.getElementById('kpi-extra').textContent='+'+fmtM(te);document.getElementById('kpi-entries').textContent=String(logs.length);document.getElementById('ponto-rows').innerHTML=logs.map(l=>\`<tr><td>\${l.name}</td><td>\${l.span}</td><td>\${fmtM(l.worked)}</td><td style="color:var(--accent)">+\${fmtM(l.extra)}</td></tr>\`).join('');}
        window.calcPonto=()=>{const name=document.getElementById('emp-name').value.trim()||'Colaborador';const i=toMin(document.getElementById('t-in').value);const l1=toMin(document.getElementById('t-l1').value);const l2=toMin(document.getElementById('t-l2').value);const o=toMin(document.getElementById('t-out').value);const worked=Math.max(0,(l1-i)+(o-l2));const extra=Math.max(0,worked-480);logs.unshift({name,span:\`\${document.getElementById('t-in').value} - \${document.getElementById('t-l1').value} / \${document.getElementById('t-l2').value} - \${document.getElementById('t-out').value}\`,worked,extra});render();};
        render();`,
      ),
  },
  {
    id: 'folha-pagamento-holerite',
    name: 'Folha de Pagamento, Encargos & Holerite',
    category: 'Folha & Fiscal',
    badge: 'INSS + IRRF + FGTS',
    description:
      'Calculador completo de folha salarial com INSS progressivo, IRRF, FGTS 8%, horas extras, comissões, vale-transporte e geração de holerite.',
    defaultConfig: {
      businessName: 'Gestão de Folha & DP',
      headline: 'Folha de Pagamento & Holerite Automático',
      subheadline: 'Calcule salários líquidos, descontos de INSS/IRRF, FGTS e encargos patronais em segundos.',
      primaryColor: '#6366f1',
      contactInfo: 'Folha Mensal • Competência Vigente',
      footerText: 'Processamento de Folha Salarial e Encargos Trabalhistas',
      modules: [
        'Cálculo Automático de INSS Progressivo',
        'Cálculo Automático de IRRF + Deduções',
        'Guia de FGTS 8% e Provisões',
        'Geração de Holerite Mensal',
      ],
    },
    buildHtml: (cfg) =>
      buildBaseShell(
        cfg,
        `<div class="card">
          <h2>Parâmetros do Colaborador</h2>
          <div class="grid">
            <div><label style="font-size:0.78rem;color:var(--muted)">Nome</label><input id="f-name" value="João Pedro Almeida" /></div>
            <div><label style="font-size:0.78rem;color:var(--muted)">Salário Base (R$)</label><input id="f-base" type="number" value="3800" /></div>
            <div><label style="font-size:0.78rem;color:var(--muted)">Horas Extras 50% (Qtd)</label><input id="f-he" type="number" value="12" /></div>
            <div><label style="font-size:0.78rem;color:var(--muted)">Comissões / Bônus (R$)</label><input id="f-bonus" type="number" value="450" /></div>
            <div><label style="font-size:0.78rem;color:var(--muted)">Dependentes IRRF</label><input id="f-dep" type="number" value="1" /></div>
            <div><label style="font-size:0.78rem;color:var(--muted)">Vale-Transporte (6%?)</label><select id="f-vt"><option value="1">Sim (Descontar 6%)</option><option value="0">Não</option></select></div>
          </div>
          <div style="margin-top:10px"><button class="btn" onclick="calcFolha()">Gerar Holerite</button></div>
        </div>
        <div class="grid">
          <div class="card"><h3>Total Proventos</h3><div class="kpi" id="k-prov">R$ 0,00</div></div>
          <div class="card"><h3>Total Descontos</h3><div class="kpi" id="k-desc">R$ 0,00</div></div>
          <div class="card"><h3>Salário Líquido</h3><div class="kpi" id="k-liq">R$ 0,00</div></div>
          <div class="card"><h3>FGTS (8% Empresa)</h3><div class="kpi" id="k-fgts">R$ 0,00</div></div>
        </div>
        <div class="card"><h2>Demonstrativo de Pagamento (Holerite)</h2><div id="holerite-box" style="font-size:0.88rem;line-height:1.7"></div></div>`,
        `const fmt=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
        function calcINSS(b){let inss=0;const faixas=[[1412,0.075],[2666.68,0.09],[4000.03,0.12],[7786.02,0.14]];let prev=0;for(const[lim,aliq]of faixas){if(b>prev){const base=Math.min(b,lim)-prev;inss+=base*aliq;prev=lim;}}return inss;}
        function calcIRRF(base){if(base<=2259.2)return 0;if(base<=2826.65)return base*0.075-169.44;if(base<=3751.05)return base*0.15-381.44;if(base<=4664.68)return base*0.225-662.77;return base*0.275-896.00;}
        window.calcFolha=()=>{const nome=document.getElementById('f-name').value;const base=parseFloat(document.getElementById('f-base').value)||0;const he=parseFloat(document.getElementById('f-he').value)||0;const bonus=parseFloat(document.getElementById('f-bonus').value)||0;const dep=parseInt(document.getElementById('f-dep').value,10)||0;const useVt=document.getElementById('f-vt').value==='1';
        const valHe=(base/220)*1.5*he;const bruto=base+valHe+bonus;const inss=calcINSS(bruto);const baseIr=Math.max(0,bruto-inss-(dep*189.59));const irrf=Math.max(0,calcIRRF(baseIr));const vt=useVt?base*0.06:0;const desc=inss+irrf+vt;const liq=bruto-desc;const fgts=bruto*0.08;
        document.getElementById('k-prov').textContent=fmt(bruto);document.getElementById('k-desc').textContent=fmt(desc);document.getElementById('k-liq').textContent=fmt(liq);document.getElementById('k-fgts').textContent=fmt(fgts);
        document.getElementById('holerite-box').innerHTML=\`<strong>Colaborador:</strong> \${nome}<br>Salário Base: \${fmt(base)} | Horas Extras: \${fmt(valHe)} | Comissões: \${fmt(bonus)}<br>(-) INSS: \${fmt(inss)} | (-) IRRF: \${fmt(irrf)} | (-) VT: \${fmt(vt)}<br><strong style="color:var(--accent)">Líquido a Receber: \${fmt(liq)}</strong> | Depósito FGTS (Empresa): \${fmt(fgts)}\`;};
        calcFolha();`,
      ),
  },
  {
    id: 'ecommerce-catalogo-whatsapp',
    name: 'Loja Virtual & Catálogo com Pedido',
    category: 'Sites & Lojas',
    badge: 'E-commerce + Link',
    description:
      'Vitrine profissional com filtro de categorias, carrinho lateral, cálculo automático do pedido e envio direto.',
    defaultConfig: {
      businessName: 'Studio Store Brasil',
      headline: 'Coleção Exclusiva & Entrega Imediata',
      subheadline: 'Escolha seus produtos favoritos e finalize o pedido em 1 clique.',
      primaryColor: '#f59e0b',
      contactInfo: 'WhatsApp: (11) 98888-7777',
      footerText: 'Loja Oficial • Compra Segura com Garantia',
      modules: [
        'Catálogo Online com Pedido WhatsApp',
        'Checkout Transparente com Link',
        'Cupons de Desconto Sazonais',
      ],
    },
    buildHtml: (cfg) =>
      buildBaseShell(
        cfg,
        `<div class="grid" id="store-grid"></div>
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
            <div><h2>Sacola de Compras</h2><p id="bag-summary" style="color:var(--muted);font-size:0.86rem">0 itens selecionados</p></div>
            <button class="btn" onclick="checkoutBag()">Confirmar Pedido (<span id="bag-total">R$ 0,00</span>)</button>
          </div>
          <div id="bag-feedback" style="font-size:0.86rem;color:var(--accent)"></div>
        </div>`,
        `const prods=[{t:'Smartwatch Titanium Pro',d:'Monitoramento avançado e bateria 14 dias.',p:489},{t:'Fone Spatial ANC',d:'Cancelamento ativo de ruído e áudio HD.',p:329},{t:'Mochila Tech Impermeável',d:'Compartimento térmico e entrada USB.',p:219},{t:'Teclado Mecânico Low-Profile',d:'Conexão tri-mode Bluetooth e RGB.',p:379}];
        let bag=[]; const fmt=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
        document.getElementById('store-grid').innerHTML=prods.map((p,i)=>\`<div class="card"><h3>\${p.t}</h3><p style="color:var(--muted);font-size:0.85rem">\${p.d}</p><div class="kpi">\${fmt(p.p)}</div><button class="btn" onclick="addBag(\${i})">Adicionar à Sacola</button></div>\`).join('');
        window.addBag=i=>{bag.push(prods[i]);const tot=bag.reduce((a,b)=>a+b.p,0);document.getElementById('bag-summary').textContent=bag.length+' itens na sacola';document.getElementById('bag-total').textContent=fmt(tot);};
        window.checkoutBag=()=>{if(!bag.length)return;document.getElementById('bag-feedback').textContent='Pedido #'+Math.floor(1000+Math.random()*9000)+' gerado com sucesso ('+bag.length+' itens).';bag=[];document.getElementById('bag-summary').textContent='0 itens selecionados';document.getElementById('bag-total').textContent='R$ 0,00';};`,
      ),
  },
  {
    id: 'site-institucional-pro',
    name: 'Site Institucional & Conversão',
    category: 'Sites & Lojas',
    badge: 'Site + Leads',
    description:
      'Página corporativa moderna com apresentação da empresa, serviços, diferenciais e formulário de orçamento ao vivo.',
    defaultConfig: {
      businessName: 'Vanguard Soluções',
      headline: 'Transformamos Tecnologia em Resultados Reais',
      subheadline: 'Consultoria, automação e sistemas sob medida para escalar sua operação com previsibilidade.',
      primaryColor: '#38bdf8',
      contactInfo: 'contato@vanguardsolucoes.com.br',
      footerText: '© Vanguard Soluções — Todos os direitos reservados',
      modules: [
        'Landing Page de Alta Conversão',
        'Captura de Leads e Formulário',
        'Blog Institucional Otimizado SEO',
      ],
    },
    buildHtml: (cfg) =>
      buildBaseShell(
        cfg,
        `<div class="grid">
          <div class="card"><h3>Atendimento Personalizado</h3><p style="color:var(--muted);font-size:0.88rem">Equipe dedicada com acompanhamento completo do diagnóstico à entrega.</p></div>
          <div class="card"><h3>Infraestrutura em Nuvem</h3><p style="color:var(--muted);font-size:0.88rem">Alta disponibilidade, segurança em camadas e acesso em qualquer dispositivo.</p></div>
          <div class="card"><h3>Indicadores em Tempo Real</h3><p style="color:var(--muted);font-size:0.88rem">Decisões orientadas por dados com painéis executivos claros.</p></div>
        </div>
        <div class="card">
          <h2>Solicitar Orçamento</h2>
          <div class="grid">
            <input id="lead-name" placeholder="Seu nome completo" />
            <input id="lead-tel" placeholder="WhatsApp ou E-mail" />
            <input id="lead-msg" placeholder="Como podemos ajudar?" />
          </div>
          <div><button class="btn" onclick="sendLead()">Enviar Solicitação</button></div>
          <div id="lead-status" style="font-size:0.86rem;color:var(--accent)"></div>
        </div>`,
        `window.sendLead=()=>{const n=document.getElementById('lead-name').value.trim();if(!n)return;document.getElementById('lead-status').textContent='Obrigado, '+n+'! Sua solicitação foi registrada com prioridade.';};`,
      ),
  },
  {
    id: 'clinica-agenda-comanda',
    name: 'Clínica, Barbearia & Agenda Online',
    category: 'Operacional',
    badge: 'Agenda + Caixa',
    description:
      'Gestão de agendamentos por horário, profissional, status de atendimento e faturamento do dia.',
    defaultConfig: {
      businessName: 'Clínica & Studio Prime',
      headline: 'Agenda Inteligente & Recepção',
      subheadline: 'Organize horários, reduza faltas e acompanhe os atendimentos do dia em um só painel.',
      primaryColor: '#f43f5e',
      contactInfo: 'Recepção • (11) 97777-2222',
      footerText: 'Agenda & Atendimento Digital Integrado',
      modules: [
        'Agendamento de Horários por Profissional',
        'Alerta de Inadimplência WhatsApp',
        'Painel de Metas da Equipe',
      ],
    },
    buildHtml: (cfg) =>
      buildBaseShell(
        cfg,
        `<div class="card">
          <h2>Novo Agendamento</h2>
          <div class="grid">
            <input id="ag-cli" placeholder="Nome do cliente / paciente" />
            <input id="ag-srv" placeholder="Procedimento / Serviço" />
            <input id="ag-hr" type="time" value="14:30" />
            <input id="ag-val" type="number" placeholder="Valor R$" value="150" />
          </div>
          <div><button class="btn" onclick="addAgenda()">Confirmar Horário</button></div>
        </div>
        <div class="card">
          <h2>Agenda do Dia</h2>
          <table><thead><tr><th>Horário</th><th>Cliente</th><th>Serviço</th><th>Valor</th></tr></thead><tbody id="ag-rows"></tbody></table>
        </div>`,
        `const ag=[{h:'09:00',c:'Fernanda Lima',s:'Avaliação Completa',v:180},{h:'10:30',c:'Rafael Mendes',s:'Atendimento Especializado',v:220}];
        const fmt=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
        function render(){document.getElementById('ag-rows').innerHTML=ag.map(a=>\`<tr><td><strong>\${a.h}</strong></td><td>\${a.c}</td><td>\${a.s}</td><td style="color:var(--accent)">\${fmt(a.v)}</td></tr>\`).join('');}
        window.addAgenda=()=>{const c=document.getElementById('ag-cli').value.trim();const s=document.getElementById('ag-srv').value.trim()||'Atendimento';const h=document.getElementById('ag-hr').value;const v=parseFloat(document.getElementById('ag-val').value)||0;if(!c)return;ag.push({h,c,s,v});ag.sort((a,b)=>a.h.localeCompare(b.h));document.getElementById('ag-cli').value='';render();};
        render();`,
      ),
  },
  {
    id: 'financeiro-dre-caixa',
    name: 'Financeiro DRE & Fluxo de Caixa',
    category: 'Folha & Fiscal',
    badge: 'DRE + Caixa',
    description:
      'Controle de receitas, despesas fixas/variáveis, margem líquida e visão consolidada de fluxo de caixa.',
    defaultConfig: {
      businessName: 'Controladoria Financeira Pro',
      headline: 'DRE Gerencial & Fluxo de Caixa',
      subheadline: 'Acompanhe entradas, saídas, saldo líquido e lucro operacional da sua empresa.',
      primaryColor: '#10b981',
      contactInfo: 'Tesouraria • Fechamento Diário',
      footerText: 'Inteligência Financeira & Controladoria',
      modules: [
        'DRE Gerencial em Tempo Real',
        'Fluxo de Caixa Diário Projetado',
        'Contas a Pagar e Receber',
      ],
    },
    buildHtml: (cfg) =>
      buildBaseShell(
        cfg,
        `<div class="grid">
          <div class="card"><h3>Receitas</h3><div class="kpi" id="fin-in">R$ 0,00</div></div>
          <div class="card"><h3>Despesas</h3><div class="kpi" id="fin-out" style="color:#fb7185">R$ 0,00</div></div>
          <div class="card"><h3>Resultado Líquido</h3><div class="kpi" id="fin-net">R$ 0,00</div></div>
        </div>
        <div class="card">
          <h2>Lançar Movimentação</h2>
          <div class="grid">
            <input id="fin-desc" placeholder="Descrição (ex: Vendas do dia, Energia)" />
            <select id="fin-type"><option value="in">Entrada (+)</option><option value="out">Saída (-)</option></select>
            <input id="fin-val" type="number" step="0.01" placeholder="Valor R$" />
          </div>
          <div><button class="btn" onclick="addFin()">Lançar no Caixa</button></div>
        </div>
        <div class="card"><h2>Extrato Consolidado</h2><table><thead><tr><th>Descrição</th><th>Tipo</th><th>Valor</th></tr></thead><tbody id="fin-rows"></tbody></table></div>`,
        `const movs=[{d:'Faturamento Balcão + PIX',t:'in',v:8450},{d:'Fornecedor Mercadorias',t:'out',v:3120},{d:'Folha & Encargos',t:'out',v:2400}];
        const fmt=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
        function render(){const tin=movs.filter(m=>m.t==='in').reduce((a,b)=>a+b.v,0);const tout=movs.filter(m=>m.t==='out').reduce((a,b)=>a+b.v,0);document.getElementById('fin-in').textContent=fmt(tin);document.getElementById('fin-out').textContent=fmt(tout);document.getElementById('fin-net').textContent=fmt(tin-tout);document.getElementById('fin-rows').innerHTML=movs.map(m=>\`<tr><td>\${m.d}</td><td>\${m.t==='in'?'Entrada':'Saída'}</td><td style="color:\${m.t==='in'?'var(--accent)':'#fb7185'}">\${m.t==='in'?'+':'-'} \${fmt(m.v)}</td></tr>\`).join('');}
        window.addFin=()=>{const d=document.getElementById('fin-desc').value.trim();const t=document.getElementById('fin-type').value;const v=parseFloat(document.getElementById('fin-val').value)||0;if(!d||v<=0)return;movs.unshift({d,t,v});document.getElementById('fin-desc').value='';document.getElementById('fin-val').value='';render();};
        render();`,
      ),
  },
];

export function buildCustomManagementSystemHtml(params: {
  sector: string;
  cfg: AdminConfig;
  selectedModules: ManagementOption[];
}): string {
  const { sector, cfg, selectedModules } = params;
  const moduleCards = selectedModules
    .map(
      (mod) => `<div class="card">
        <span style="font-family:monospace;font-size:0.75rem;color:var(--accent)">${escapeHtml(mod.code)} · ${escapeHtml(mod.domain)}</span>
        <h3>${escapeHtml(mod.label)}</h3>
        <p style="color:var(--muted);font-size:0.84rem">Módulo operacional ativo para ${escapeHtml(sector)} com registro instantâneo.</p>
        <div style="display:flex;gap:8px;align-items:center;margin-top:auto">
          <button class="btn-ghost" onclick="triggerMod('${escapeHtml(mod.code)}','${escapeHtml(mod.label)}')">Executar Rotina</button>
        </div>
      </div>`,
    )
    .join('');

  return buildBaseShell(
    {
      ...cfg,
      modules: selectedModules.map((m) => m.label).slice(0, 30),
    },
    `<div class="grid">
      <div class="card"><h3>Setor Configurado</h3><div class="kpi" style="font-size:1.15rem">${escapeHtml(sector)}</div></div>
      <div class="card"><h3>Módulos Ativos</h3><div class="kpi">${selectedModules.length}</div></div>
      <div class="card"><h3>Execuções na Sessão</h3><div class="kpi" id="ops-count">0</div></div>
    </div>
    <div class="grid">${moduleCards || '<div class="card"><p style="color:var(--muted)">Nenhum módulo selecionado.</p></div>'}</div>
    <div class="card">
      <h2>Log Operacional ao Vivo</h2>
      <div id="ops-log" style="font-family:monospace;font-size:0.82rem;color:#cbd5e1;line-height:1.6">Sistema iniciado e pronto para operação.</div>
    </div>`,
    `let ops=0;
    window.triggerMod=(code,label)=>{ops+=1;document.getElementById('ops-count').textContent=String(ops);const now=new Date().toLocaleTimeString('pt-BR');const log=document.getElementById('ops-log');log.innerHTML='<div>['+now+'] '+code+' — '+label+' executado com sucesso.</div>'+log.innerHTML;};`,
  );
}

/**
 * Updates branding, headline, colors, contacts, footer, and modules inside any HTML5 document
 * without destroying custom interactive JS logic.
 */
export function applyAdminConfigToHtml(
  html: string,
  cfg: AdminConfig,
): string {
  const accent = sanitizeColor(cfg.primaryColor);
  let next = html;

  // Update embedded ADMIN_META comment if present
  const safeMeta = JSON.stringify(cfg).replace(/-->/g, '');
  if (/<!--\s*ADMIN_META:[\s\S]*?-->/.test(next)) {
    next = next.replace(
      /<!--\s*ADMIN_META:[\s\S]*?-->/,
      `<!-- ADMIN_META:${safeMeta} -->`,
    );
  }

  // Update CSS --accent variable if present
  next = next.replace(
    /(--accent:\s*)#[0-9a-fA-F]{3,8}/g,
    `$1${accent}`,
  );

  // Update <title>
  const cleanTitle = escapeHtml(
    `${cfg.businessName || 'Sistema'} — ${cfg.headline || ''}`.trim(),
  );
  if (/<title>[\s\S]*?<\/title>/i.test(next)) {
    next = next.replace(/<title>[\s\S]*?<\/title>/i, `<title>${cleanTitle}</title>`);
  }

  // Update structured admin IDs if present
  next = next.replace(
    /(id="adm-business"[^>]*>)[\s\S]*?(<\/span>)/,
    `$1${escapeHtml(cfg.businessName)}$2`,
  );
  next = next.replace(
    /(id="adm-contact"[^>]*>)[\s\S]*?(<\/div>)/,
    `$1${escapeHtml(cfg.contactInfo)}$2`,
  );
  next = next.replace(
    /(id="adm-headline"[^>]*>)[\s\S]*?(<\/h1>)/,
    `$1${escapeHtml(cfg.headline)}$2`,
  );
  next = next.replace(
    /(id="adm-subheadline"[^>]*>)[\s\S]*?(<\/p>)/,
    `$1${escapeHtml(cfg.subheadline)}$2`,
  );
  next = next.replace(
    /(id="adm-footer"[^>]*>)[\s\S]*?(<\/footer>)/,
    `$1${escapeHtml(cfg.footerText)}$2`,
  );

  const chipsHtml = (cfg.modules ?? [])
    .map((m) => `<span class="mod-chip">${escapeHtml(m)}</span>`)
    .join('');
  next = next.replace(
    /(id="adm-modules"[^>]*>)[\s\S]*?(<\/div>)/,
    `$1${chipsHtml}$2`,
  );

  // If AI-generated HTML didn't include structured adm-* IDs, update first <h1> gracefully
  if (!/id="adm-headline"/i.test(next) && cfg.headline.trim()) {
    next = next.replace(
      /(<h1\b[^>]*>)([\s\S]*?)(<\/h1>)/i,
      `$1${escapeHtml(cfg.headline)}$3`,
    );
  }

  return next;
}

export interface EditableHtmlField {
  id: string;
  tag: string;
  label: string;
  originalText: string;
  currentText: string;
}

export function extractEditableFieldsFromHtml(html: string): EditableHtmlField[] {
  if (!html || typeof DOMParser === 'undefined') return [];
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const selectors: Array<{ sel: string; label: string }> = [
      { sel: 'h1', label: 'Título Principal' },
      { sel: 'h2', label: 'Subtítulo / Seção' },
      { sel: 'h3', label: 'Bloco / Card' },
      { sel: 'button, a.btn, .cta, [role="button"]', label: 'Botão / Ação' },
      { sel: 'p', label: 'Texto / Parágrafo' },
    ];
    const seen = new Set<string>();
    const fields: EditableHtmlField[] = [];

    for (const { sel, label } of selectors) {
      const nodes = Array.from(doc.querySelectorAll(sel));
      for (const node of nodes) {
        const raw = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (!raw || raw.length < 2 || raw.length > 180) continue;
        if (seen.has(raw)) continue;
        seen.add(raw);
        fields.push({
          id: `fld_${fields.length + 1}`,
          tag: node.tagName.toLowerCase(),
          label: `${label} (${node.tagName.toLowerCase()})`,
          originalText: raw,
          currentText: raw,
        });
        if (fields.length >= 14) return fields;
      }
    }
    return fields;
  } catch {
    return [];
  }
}

export function applyDashboardEditsToHtml(
  html: string,
  cfg: AdminConfig,
  editedFields: EditableHtmlField[],
): string {
  let next = applyAdminConfigToHtml(html, cfg);

  if (typeof DOMParser !== 'undefined' && editedFields.length > 0) {
    try {
      const doc = new DOMParser().parseFromString(next, 'text/html');
      let changed = false;
      for (const field of editedFields) {
        const target = field.originalText.trim();
        const replacement = field.currentText.trim();
        if (!target || !replacement || target === replacement) continue;

        const candidates = Array.from(doc.querySelectorAll(field.tag));
        for (const el of candidates) {
          const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (txt === target) {
            el.textContent = replacement;
            changed = true;
            break;
          }
        }
      }
      if (changed) {
        next = `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`;
      }
    } catch {
      // Fallback safely if DOM parsing fails
    }
  }

  return next;
}

const LOCAL_SITE_PREFIX = 'ter_published_site_';

export function saveSiteLocalFallback(site: PublishedSite): void {
  try {
    localStorage.setItem(
      `${LOCAL_SITE_PREFIX}${site.id}`,
      JSON.stringify(site),
    );
  } catch {
    // Ignore quota errors
  }
}

export function loadSiteLocalFallback(siteId: string): PublishedSite | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_SITE_PREFIX}${siteId}`);
    if (!raw) return null;
    return JSON.parse(raw) as PublishedSite;
  } catch {
    return null;
  }
}
