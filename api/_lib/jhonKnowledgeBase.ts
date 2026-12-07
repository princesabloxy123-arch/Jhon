import fs from 'node:fs';
import path from 'node:path';
import {
  searchCityPhotosAndPlace,
  type CitySearchResult,
} from './placesAndImages.js';
import {
  getConfiguredGeminiSlots,
  getPoolNodesSummary,
  isPoolSlotReady,
  resetAllPoolCooldowns,
  type ApiNodeSummary,
} from './customAiPool.js';
import {
  detectMediaIntentFromText,
  resolveMediaSearch,
  type MediaCommandPayload,
} from './mediaCatalog.js';
import { runOpenWebApiSweep } from './openWebApiSweep.js';

export type RobotSourceMode = 'gemini-api' | 'backup-kb';

export interface KbLink {
  title: string;
  uri: string;
}

export interface LearnedQaEntry {
  id: string;
  question: string;
  normalizedQuestion: string;
  tokens: string[];
  answer: string;
  action?:
    | 'open_workspace'
    | 'close_workspace'
    | 'open_response'
    | 'open_memory'
    | 'open_templates'
    | 'open_studio'
    | 'open_gps'
    | 'open_photos'
    | 'open_media'
    | 'open_tourism'
    | 'open_tv_showcase'
    | 'close_tv_showcase'
    | null;
  links?: KbLink[];
  category: string;
  createdAtMs: number;
  hits: number;
}

export interface BackupKbQueryResult {
  replyText: string;
  workspaceArtifact: {
    title: string;
    mode: 'preview' | 'terminal' | 'links' | 'document';
    htmlContent?: string;
    codeOrTerminal?: string;
    summary: string;
    links: KbLink[];
  } | null;
  citySearchResult?: CitySearchResult | null;
  mediaCommand?: MediaCommandPayload | null;
  links: KbLink[];
  action:
    | 'open_workspace'
    | 'close_workspace'
    | 'open_response'
    | 'open_memory'
    | 'open_templates'
    | 'open_studio'
    | 'open_gps'
    | 'open_photos'
    | 'open_media'
    | 'open_tourism'
    | 'open_tv_showcase'
    | 'close_tv_showcase'
    | null;
  activeRouter: string;
  matchedCategory: string;
}

export interface ApiRouterStatus {
  mode: RobotSourceMode;
  manualBankOnly: boolean;
  shouldTryGemini: boolean;
  cooldownUntilMs: number;
  cooldownRemainingSec: number;
  lastError: string | null;
  lastSuccessAtMs: number | null;
  lastFailureAtMs: number | null;
  matrixEntriesCount: number;
  learnedEntriesCount: number;
  customEntriesCount: number;
  totalIndexedCount: number;
  geminiKeysCount?: number;
  customApisCount?: number;
  totalApiNodesCount?: number;
  healthyApiNodesCount?: number;
  activeProviderLabel?: string;
  apiNodes?: ApiNodeSummary[];
}

const SECTORS = [
  { id: 'supermercado', label: 'Supermercado & Mercadinho', keys: ['supermercado', 'mercado', 'mercadinho', 'mercearia', 'hortifruti'] },
  { id: 'restaurante', label: 'Restaurante, Bar & Delivery', keys: ['restaurante', 'bar', 'lanchonete', 'pizzaria', 'delivery', 'hamburgueria', 'comida'] },
  { id: 'farmacia', label: 'Farmácia & Drogaria', keys: ['farmacia', 'drogaria', 'remedio', 'medicamento'] },
  { id: 'clinica', label: 'Clínica, Saúde & Estética', keys: ['clinica', 'consultorio', 'medico', 'dentista', 'odonto', 'estetica', 'saude'] },
  { id: 'oficina', label: 'Oficina Mecânica & Autopeças', keys: ['oficina', 'mecanica', 'autopecas', 'carro', 'moto', 'veiculo'] },
  { id: 'moda', label: 'Moda, Calçados & Loja de Roupas', keys: ['roupa', 'moda', 'calcado', 'loja', 'boutique', 'vestuario'] },
  { id: 'salao', label: 'Salão, Barbearia & Spa', keys: ['salao', 'barbearia', 'cabelo', 'manicure', 'spa', 'beleza'] },
  { id: 'petshop', label: 'Pet Shop & Veterinária', keys: ['pet', 'petshop', 'veterinaria', 'cachorro', 'gato', 'racao'] },
  { id: 'construcao', label: 'Material de Construção & Ferragens', keys: ['construcao', 'ferragem', 'eletrica', 'hidraulica', 'tinta', 'obra'] },
  { id: 'academia', label: 'Academia, Cross & Personal', keys: ['academia', 'crossfit', 'treino', 'personal', 'musculacao'] },
  { id: 'escola', label: 'Escola, Cursos & Mentorias', keys: ['escola', 'curso', 'mentoria', 'aula', 'aluno', 'ensino'] },
  { id: 'imobiliaria', label: 'Imobiliária & Condomínios', keys: ['imobiliaria', 'imovel', 'casa', 'apartamento', 'aluguel', 'condominio'] },
  { id: 'contabilidade', label: 'Escritório Contábil & Advocacia', keys: ['contabilidade', 'contador', 'advocacia', 'advogado', 'escritorio', 'juridico'] },
  { id: 'distribuidora', label: 'Distribuidora & Atacado', keys: ['distribuidora', 'atacado', 'bebidas', 'fornecedor', 'lote'] },
  { id: 'logistica', label: 'Logística, Frota & Transportes', keys: ['logistica', 'frota', 'transporte', 'frete', 'caminhao', 'entrega'] },
  { id: 'hotel', label: 'Hotelaria & Pousadas', keys: ['hotel', 'pousada', 'hospedagem', 'reserva', 'quarto'] },
  { id: 'ecommerce', label: 'E-commerce & Loja Virtual', keys: ['ecommerce', 'loja virtual', 'online', 'vendas online', 'carrinho'] },
  { id: 'padaria', label: 'Padaria, Confeitaria & Café', keys: ['padaria', 'confeitaria', 'pao', 'bolo', 'cafeteria'] },
  { id: 'marcenaria', label: 'Indústria, Marcenaria & Fábrica', keys: ['industria', 'marcenaria', 'fabrica', 'producao', 'moveis'] },
  { id: 'agro', label: 'Agronegócio & Casa Agropecuária', keys: ['agro', 'agropecuaria', 'fazenda', 'insumo', 'rural'] },
  { id: 'otica', label: 'Ótica & Relojoaria', keys: ['otica', 'oculos', 'lente', 'relogio'] },
  { id: 'informatica', label: 'Assistência Técnica & Informática', keys: ['informatica', 'celular', 'assistencia', 'computador', 'notebook'] },
  { id: 'eventos', label: 'Eventos, Buffet & Locação', keys: ['evento', 'buffet', 'festa', 'locacao', 'casamento'] },
  { id: 'seguranca', label: 'Segurança, Portaria & Monitoramento', keys: ['seguranca', 'portaria', 'vigilancia', 'monitoramento'] },
  { id: 'empresarial', label: 'Gestão Empresarial Multi-Lojas', keys: ['empresa', 'empresarial', 'multiloja', 'filial', 'corporativo', 'negocio'] },
] as const;

const MODULES_CATALOG = [
  // PDV & Frente de Caixa (16)
  { code: 'MOD-0101', domain: 'PDV & Frente de Caixa', label: 'Abertura e Fechamento de Caixa', keys: ['abertura', 'fechamento', 'caixa', 'pdv', 'turno'], summary: 'Controla abertura com fundo de troco, movimentações do turno e conferência cega no encerramento.' },
  { code: 'MOD-0102', domain: 'PDV & Frente de Caixa', label: 'Sangria e Suprimento Auditado', keys: ['sangria', 'suprimento', 'retirada', 'troco'], summary: 'Registra retiradas e reforços de dinheiro no caixa com justificativa e assinatura do operador.' },
  { code: 'MOD-0103', domain: 'PDV & Frente de Caixa', label: 'Leitor de Código de Barras EAN-13', keys: ['codigo de barras', 'ean', 'leitor', 'scanner', 'bipar'], summary: 'Permite bipar produtos em milissegundos no balcão com busca automática por código ou nome.' },
  { code: 'MOD-0104', domain: 'PDV & Frente de Caixa', label: 'Pagamento Instantâneo PIX QR', keys: ['pix', 'qr', 'qrcode', 'pagamento instantaneo'], summary: 'Gera QR Code PIX no balcão e confirma o recebimento integrado ao fechamento do caixa.' },
  { code: 'MOD-0105', domain: 'PDV & Frente de Caixa', label: 'Emissão de Cupom NFC-e / SAT', keys: ['nfce', 'cupom', 'fiscal', 'sat', 'nota fiscal'], summary: 'Prepara e organiza a emissão fiscal de cupom ao consumidor com CPF na nota e XML arquivado.' },
  { code: 'MOD-0106', domain: 'PDV & Frente de Caixa', label: 'Teclado Rápido de Balcão', keys: ['atalho', 'teclado rapido', 'balcao', 'agilidade'], summary: 'Atalhos de teclado F1–F12 para finalizar vendas em segundos sem depender do mouse.' },
  { code: 'MOD-0107', domain: 'PDV & Frente de Caixa', label: 'Desconto Autorizado por Senha', keys: ['desconto', 'gerente', 'autorizacao', 'senha'], summary: 'Limita descontos acima da margem permitida exigindo liberação do supervisor.' },
  { code: 'MOD-0108', domain: 'PDV & Frente de Caixa', label: 'Troca, Devolução e Vale-Crédito', keys: ['troca', 'devolucao', 'vale', 'credito'], summary: 'Estorna estoque automaticamente na devolução e gera vale-crédito vinculado ao cliente.' },
  { code: 'MOD-0109', domain: 'PDV & Frente de Caixa', label: 'Múltiplas Formas de Pagamento', keys: ['cartao', 'credito', 'debito', 'dinheiro', 'parcelado'], summary: 'Divide a mesma venda entre dinheiro, PIX, débito e cartão de crédito.' },
  { code: 'MOD-0110', domain: 'PDV & Frente de Caixa', label: 'Comanda Eletrônica de Mesas', keys: ['comanda', 'mesa', 'garcom', 'consumo'], summary: 'Controla pedidos abertos por mesa ou cartão individual com envio para cozinha e balcão.' },
  { code: 'MOD-0111', domain: 'PDV & Frente de Caixa', label: 'Delivery e Taxa por Bairro', keys: ['delivery', 'entrega', 'taxa', 'bairro', 'motoboy'], summary: 'Calcula taxa de entrega por região, organiza fila de despacho e status do pedido.' },
  { code: 'MOD-0112', domain: 'PDV & Frente de Caixa', label: 'Balcão Express Sem Cadastro', keys: ['express', 'rapido', 'consumidor final'], summary: 'Vende em 2 cliques para cliente balcão sem exigir preenchimento de cadastro longo.' },
  { code: 'MOD-0113', domain: 'PDV & Frente de Caixa', label: 'Venda Fiado / Crediário Próprio', keys: ['fiado', 'crediario', 'carnê', 'prazo', 'pendencia'], summary: 'Controla limite por cliente, datas de vencimento e recebimento parcial ou total.' },
  { code: 'MOD-0114', domain: 'PDV & Frente de Caixa', label: 'Integração com Balança e Pesagem', keys: ['balanca', 'peso', 'quilo', 'etiqueta'], summary: 'Lê códigos pesáveis gerados em balança calculando valor proporcional por grama/quilo.' },
  { code: 'MOD-0115', domain: 'PDV & Frente de Caixa', label: 'Fechamento Cego por Operador', keys: ['fechamento cego', 'operador', 'conferencia'], summary: 'O operador informa o valor contado antes de ver o total do sistema para auditoria fiel.' },
  { code: 'MOD-0116', domain: 'PDV & Frente de Caixa', label: 'Apuração de Quebra de Caixa', keys: ['quebra', 'sobra', 'falta', 'diferenca'], summary: 'Aponta sobras ou faltas por operador e gera histórico diário de conferência.' },

  // Fechamento de Horário & Ponto (16)
  { code: 'MOD-0201', domain: 'Fechamento de Horário & Ponto', label: 'Batida de Ponto por Foto / GPS', keys: ['ponto', 'batida', 'relogio', 'gps', 'checkin'], summary: 'Registra entrada, intervalo e saída com geolocalização e horário exato em tempo real.' },
  { code: 'MOD-0202', domain: 'Fechamento de Horário & Ponto', label: 'Cálculo de Hora Extra 50% e 100%', keys: ['hora extra', 'horas extras', '50%', '100%', 'adicional'], summary: 'Separa automaticamente horas extras de dias úteis (50%) e domingos/feriados (100%).' },
  { code: 'MOD-0203', domain: 'Fechamento de Horário & Ponto', label: 'Adicional Noturno 20% + Redução', keys: ['noturno', 'adicional noturno', 'madrugada', '22h'], summary: 'Aplica a hora noturna reduzida (52m30s) das 22h às 5h com adicional de 20%.' },
  { code: 'MOD-0204', domain: 'Fechamento de Horário & Ponto', label: 'Banco de Horas Mensal e Semestral', keys: ['banco de horas', 'credito horas', 'debito horas', 'compensacao'], summary: 'Acumula saldos positivos e negativos de jornada para compensação ou pagamento.' },
  { code: 'MOD-0205', domain: 'Fechamento de Horário & Ponto', label: 'Controle de Intervalo Intrajornada', keys: ['intervalo', 'almoco', 'intrajornada', 'pausa'], summary: 'Monitora o tempo mínimo de almoço/descanso evitando passivos trabalhistas.' },
  { code: 'MOD-0206', domain: 'Fechamento de Horário & Ponto', label: 'Escala 12x36, 6x1 e 5x2', keys: ['escala', '12x36', '6x1', '5x2', 'folga', 'revezamento'], summary: 'Monta escalas automáticas com controle de folgas dominicais e trocas de plantão.' },
  { code: 'MOD-0207', domain: 'Fechamento de Horário & Ponto', label: 'Fechamento de Cartão Ponto PDF', keys: ['cartao ponto', 'fechamento de horario', 'espelho', 'pdf'], summary: 'Consolida todas as marcações do mês prontas para impressão, assinatura e folha.' },
  { code: 'MOD-0208', domain: 'Fechamento de Horário & Ponto', label: 'Abono de Atestado Médico', keys: ['atestado', 'abono', 'falta justificada', 'licenca'], summary: 'Lança justificativas e atestados por horas ou dias sem descontar o salário do colaborador.' },
  { code: 'MOD-0209', domain: 'Fechamento de Horário & Ponto', label: 'Alerta de Atrasos e Faltas', keys: ['atraso', 'falta', 'ausencia', 'alerta'], summary: 'Notifica atrasos acima da tolerância legal e faltas não justificadas no turno.' },
  { code: 'MOD-0210', domain: 'Fechamento de Horário & Ponto', label: 'Espelho de Ponto Assinável', keys: ['espelho de ponto', 'assinatura', 'comprovante'], summary: 'Gera espelho mensal detalhado dia a dia para conferência e aceite do funcionário.' },
  { code: 'MOD-0211', domain: 'Fechamento de Horário & Ponto', label: 'DSR sobre Horas Extras', keys: ['dsr', 'repouso semanal', 'descanso'], summary: 'Calcula o reflexo proporcional das horas extras e comissões no Descanso Semanal Remunerado.' },
  { code: 'MOD-0212', domain: 'Fechamento de Horário & Ponto', label: 'Calendário de Feriados Locais', keys: ['feriado', 'municipal', 'estadual', 'calendario'], summary: 'Diferencia automaticamente feriados nacionais, estaduais e municipais no fechamento.' },
  { code: 'MOD-0213', domain: 'Fechamento de Horário & Ponto', label: 'Tolerância CLT Art. 58 (5/10 min)', keys: ['tolerancia', 'clt', 'art 58', 'minutos'], summary: 'Aplica a regra legal de até 5 minutos por batida respeitando o limite de 10 minutos diários.' },
  { code: 'MOD-0214', domain: 'Fechamento de Horário & Ponto', label: 'Relatório de Absenteísmo', keys: ['absenteismo', 'indice faltas', 'produtividade'], summary: 'Mede horas previstas versus trabalhadas por setor para tomada de decisão gerencial.' },
  { code: 'MOD-0215', domain: 'Fechamento de Horário & Ponto', label: 'Plantão e Sobreaviso Técnico', keys: ['plantao', 'sobreaviso', 'chamado'], summary: 'Calcula adicional de sobreaviso (1/3 da hora normal) e horas efetivas de acionamento.' },
  { code: 'MOD-0216', domain: 'Fechamento de Horário & Ponto', label: 'Exportação AFD / Portaria 671', keys: ['afd', 'portaria 671', 'mte', 'arquivo ponto'], summary: 'Mantém trilha auditável compatível com padrões fiscais e exportação de registros.' },

  // Folha de Pagamento & Encargos (16)
  { code: 'MOD-0301', domain: 'Folha de Pagamento & Encargos', label: 'Cálculo de INSS Progressivo', keys: ['inss', 'desconto inss', 'faixa', 'previdencia'], summary: 'Calcula alíquota efetiva progressiva por faixa salarial conforme tabela vigente.' },
  { code: 'MOD-0302', domain: 'Folha de Pagamento & Encargos', label: 'Cálculo de IRRF + Deduções', keys: ['irrf', 'imposto de renda', 'dependente', 'deducao'], summary: 'Apura imposto retido na fonte considerando INSS, dependentes e desconto simplificado.' },
  { code: 'MOD-0303', domain: 'Folha de Pagamento & Encargos', label: 'Guia de FGTS 8% e Provisões', keys: ['fgts', '8%', 'provisao', 'deposito'], summary: 'Apura automaticamente 8% de FGTS mensal além de provisões de férias e 13º salário.' },
  { code: 'MOD-0304', domain: 'Folha de Pagamento & Encargos', label: 'Geração de Holerite Mensal', keys: ['holerite', 'contracheque', 'folha de pagamento', 'salario'], summary: 'Emite demonstrativo completo de proventos, descontos, bases e líquido a receber.' },
  { code: 'MOD-0305', domain: 'Folha de Pagamento & Encargos', label: 'Adiantamento Quinzenal (40%)', keys: ['adiantamento', 'vale', 'quinzena', '40%'], summary: 'Gera folha de adiantamento salarial no dia 15/20 com desconto automático no fechamento.' },
  { code: 'MOD-0306', domain: 'Folha de Pagamento & Encargos', label: 'Férias Proporcionais + 1/3', keys: ['ferias', 'abono pecuniario', 'terco constitucional'], summary: 'Calcula férias integrais, proporcionais, abono e adicional constitucional de 1/3.' },
  { code: 'MOD-0307', domain: 'Folha de Pagamento & Encargos', label: '13º Salário 1ª e 2ª Parcelas', keys: ['13', 'decimo terceiro', 'parcela', 'natal'], summary: 'Apura avos trabalhados, médias de extras/comissões e descontos na 2ª parcela.' },
  { code: 'MOD-0308', domain: 'Folha de Pagamento & Encargos', label: 'Comissões sobre Metas de Venda', keys: ['comissao', 'meta', 'premio', 'vendedor'], summary: 'Integra vendas fechadas no PDV diretamente aos proventos do vendedor na folha.' },
  { code: 'MOD-0309', domain: 'Folha de Pagamento & Encargos', label: 'Vale-Transporte (Desconto 6%)', keys: ['vale transporte', 'vt', '6%', 'passagem'], summary: 'Calcula a cota de 6% limitada ao custo real das passagens entregues no mês.' },
  { code: 'MOD-0310', domain: 'Folha de Pagamento & Encargos', label: 'Vale-Alimentação e Refeição PAT', keys: ['vale alimentacao', 'va', 'vr', 'refeicao', 'pat'], summary: 'Controla crédito mensal por dias trabalhados com regras de coparticipação.' },
  { code: 'MOD-0311', domain: 'Folha de Pagamento & Encargos', label: 'Simulador de Rescisão CLT', keys: ['rescisao', 'demissao', 'acerto', 'multa fgts'], summary: 'Simula saldo de salário, aviso, férias, 13º e multa de 40% antes do desligamento.' },
  { code: 'MOD-0312', domain: 'Folha de Pagamento & Encargos', label: 'Aviso Prévio Indenizado/Trabalhado', keys: ['aviso previo', 'proporcional', 'lei 12506'], summary: 'Adiciona 3 dias por ano trabalhado conforme regra trabalhista proporcional.' },
  { code: 'MOD-0313', domain: 'Folha de Pagamento & Encargos', label: 'Insalubridade e Periculosidade', keys: ['insalubridade', 'periculosidade', '30%', '20%', '40%'], summary: 'Aplica adicionais de risco sobre salário mínimo ou salário base conforme enquadramento.' },
  { code: 'MOD-0314', domain: 'Folha de Pagamento & Encargos', label: 'Salário-Família por Dependente', keys: ['salario familia', 'cota', 'filho'], summary: 'Inclui cota por filho elegível dentro da faixa salarial definida pelo INSS.' },
  { code: 'MOD-0315', domain: 'Folha de Pagamento & Encargos', label: 'Custo Total do Colaborador', keys: ['custo colaborador', 'encargos', 'rateio folha'], summary: 'Mostra o custo real mensal somando salário, FGTS, INSS patronal, provisões e benefícios.' },
  { code: 'MOD-0316', domain: 'Folha de Pagamento & Encargos', label: 'Lote de Pagamento Bancário CNAB', keys: ['cnab', 'lote pagamento', 'transferencia salarios'], summary: 'Organiza lista de pagamentos PIX/TED para quitação em massa da folha mensal.' },

  // Estoque & Compras (16)
  { code: 'MOD-0401', domain: 'Estoque & Compras', label: 'Curva ABC de Giro de Produtos', keys: ['curva abc', 'giro', 'mais vendidos', 'estoque'], summary: 'Classifica itens A, B e C por faturamento e frequência para focar capital de giro.' },
  { code: 'MOD-0402', domain: 'Estoque & Compras', label: 'Alerta de Estoque Mínimo', keys: ['estoque minimo', 'acabando', 'reposicao', 'ruptura'], summary: 'Avisa automaticamente antes que o produto zere nas prateleiras.' },
  { code: 'MOD-0403', domain: 'Estoque & Compras', label: 'Controle de Lote e Validade', keys: ['lote', 'validade', 'vencimento', 'pvps'], summary: 'Controla vencimentos próximos para campanhas promocionais e descarte zero.' },
  { code: 'MOD-0404', domain: 'Estoque & Compras', label: 'Entrada de Nota XML NF-e', keys: ['xml', 'nfe', 'nota entrada', 'fornecedor'], summary: 'Importa itens da nota do fornecedor atualizando estoque, custo e preço de venda.' },
  { code: 'MOD-0405', domain: 'Estoque & Compras', label: 'Grade de Tamanho e Cor', keys: ['grade', 'tamanho', 'cor', 'variacao'], summary: 'Gerencia variações P/M/G/GG, numeração e cores dentro de um único produto pai.' },
  { code: 'MOD-0406', domain: 'Estoque & Compras', label: 'Inventário Rotativo por Celular', keys: ['inventario', 'contagem', 'balanco'], summary: 'Permite contar prateleiras pelo celular ajustando divergências em tempo real.' },
  { code: 'MOD-0407', domain: 'Estoque & Compras', label: 'Transferência Entre Filiais', keys: ['transferencia', 'filial', 'matriz', 'deposito'], summary: 'Movimenta mercadorias entre depósito central e lojas com registro de saída e entrada.' },
  { code: 'MOD-0408', domain: 'Estoque & Compras', label: 'Ficha Técnica de Produção', keys: ['ficha tecnica', 'receita', 'insumo', 'composicao'], summary: 'Baixa automaticamente ingredientes ou matérias-primas a cada produto montado.' },
  { code: 'MOD-0409', domain: 'Estoque & Compras', label: 'Cotação com 3 Fornecedores', keys: ['cotacao', 'compra', 'melhor preco'], summary: 'Compara prazos e preços unitários antes de aprovar o pedido de compra.' },
  { code: 'MOD-0410', domain: 'Estoque & Compras', label: 'Ordem de Compra Automática', keys: ['ordem de compra', 'pedido fornecedor', 'ressuprimento'], summary: 'Sugere quantidades ideais de compra com base na média de vendas dos últimos dias.' },
  { code: 'MOD-0411', domain: 'Estoque & Compras', label: 'Etiquetas Térmicas de Preço', keys: ['etiqueta', 'gondola', 'impressao', 'preco'], summary: 'Gera layout de etiquetas com nome, código de barras e preço promocional.' },
  { code: 'MOD-0412', domain: 'Estoque & Compras', label: 'Perdas, Quebras e Consumo Interno', keys: ['perda', 'quebra', 'avaria', 'consumo interno'], summary: 'Separa baixas operacionais de vendas para manter margem real sempre correta.' },
  { code: 'MOD-0413', domain: 'Estoque & Compras', label: 'Kits e Combos Promocionais', keys: ['kit', 'combo', 'pacote', 'promocao'], summary: 'Agrupa vários produtos em uma oferta única baixando todos os componentes na venda.' },
  { code: 'MOD-0414', domain: 'Estoque & Compras', label: 'Tabela de Preço Atacado/Varejo', keys: ['atacado', 'varejo', 'tabela preco', 'markup'], summary: 'Altera automaticamente o valor unitário conforme a quantidade comprada pelo cliente.' },
  { code: 'MOD-0415', domain: 'Estoque & Compras', label: 'Custo Médio Ponderado', keys: ['custo medio', 'lucro', 'margem', 'precificacao'], summary: 'Recalcula custo unitário e sugere preço de venda protegendo a margem líquida.' },
  { code: 'MOD-0416', domain: 'Estoque & Compras', label: 'Rastreio por Número de Série', keys: ['serie', 'imei', 'garantia', 'rastreio'], summary: 'Acompanha garantia e histórico de assistência pelo número de série individual.' },

  // Financeiro & Fiscal (16)
  { code: 'MOD-0501', domain: 'Financeiro & Fiscal', label: 'DRE Gerencial em Tempo Real', keys: ['dre', 'resultado', 'lucro liquido', 'demonstrativo'], summary: 'Consolida receita bruta, impostos, custos variáveis, despesas fixas e lucro real.' },
  { code: 'MOD-0502', domain: 'Financeiro & Fiscal', label: 'Fluxo de Caixa Diário Projetado', keys: ['fluxo de caixa', 'saldo', 'previsao financeira'], summary: 'Mostra entradas e saídas previstas para os próximos 30, 60 e 90 dias.' },
  { code: 'MOD-0503', domain: 'Financeiro & Fiscal', label: 'Contas a Pagar e Receber', keys: ['contas a pagar', 'contas a receber', 'boleto', 'vencimento'], summary: 'Organiza títulos por vencimento, categoria, fornecedor e status de quitação.' },
  { code: 'MOD-0504', domain: 'Financeiro & Fiscal', label: 'Conciliação Bancária OFX', keys: ['conciliacao', 'extrato', 'ofx', 'banco'], summary: 'Cruza movimentações do banco com lançamentos internos evitando erros de caixa.' },
  { code: 'MOD-0505', domain: 'Financeiro & Fiscal', label: 'Boleto Registrado e Cobrança', keys: ['cobranca', 'boleto', 'fatura', 'recibo'], summary: 'Gera links de cobrança, segunda via e controle de recebimentos por cliente.' },
  { code: 'MOD-0506', domain: 'Financeiro & Fiscal', label: 'Centro de Custos por Setor', keys: ['centro de custo', 'departamento', 'despesa'], summary: 'Identifica exatamente quais setores ou obras consomem mais recursos.' },
  { code: 'MOD-0507', domain: 'Financeiro & Fiscal', label: 'Rateio de Despesas Fixas', keys: ['rateio', 'aluguel', 'energia', 'despesa fixa'], summary: 'Distribui energia, aluguel e internet proporcionalmente entre filiais ou linhas.' },
  { code: 'MOD-0508', domain: 'Financeiro & Fiscal', label: 'Ponto de Equilíbrio Financeiro', keys: ['ponto de equilibrio', 'meta minima', 'break even'], summary: 'Calcula quanto a empresa precisa faturar no mês para cobrir 100% dos custos.' },
  { code: 'MOD-0509', domain: 'Financeiro & Fiscal', label: 'Apuração Simples Nacional DAS', keys: ['simples nacional', 'das', 'imposto', 'tributo'], summary: 'Estima alíquota efetiva do Anexo I–V e provisiona o valor da guia mensal.' },
  { code: 'MOD-0510', domain: 'Financeiro & Fiscal', label: 'Controle de Cartões e Taxas MDR', keys: ['taxa cartao', 'mdr', 'maquininha', 'antecipacao'], summary: 'Audita taxas cobradas pelas operadoras de cartão e agenda de recebíveis.' },
  { code: 'MOD-0511', domain: 'Financeiro & Fiscal', label: 'Orçamento Anual vs Realizado', keys: ['orcamento', 'meta financeira', 'planejamento'], summary: 'Compara teto de gastos orçado com o valor realmente gasto mês a mês.' },
  { code: 'MOD-0512', domain: 'Financeiro & Fiscal', label: 'Recibos Digitais Numerados', keys: ['recibo', 'comprovante', 'numerado'], summary: 'Emite recibos padronizados com valor por extenso, data e dados do pagador.' },
  { code: 'MOD-0513', domain: 'Financeiro & Fiscal', label: 'Alerta de Inadimplência WhatsApp', keys: ['inadimplencia', 'cobranca whatsapp', 'atrasado'], summary: 'Prepara lembretes amigáveis de vencimento com envio direto pelo WhatsApp.' },
  { code: 'MOD-0514', domain: 'Financeiro & Fiscal', label: 'Margem de Contribuição por Item', keys: ['margem contribuicao', 'rentabilidade', 'lucro produto'], summary: 'Revela quais itens dão mais lucro líquido após custos e comissões.' },
  { code: 'MOD-0515', domain: 'Financeiro & Fiscal', label: 'Livro Caixa Livro-Razão', keys: ['livro caixa', 'razao', 'movimento financeiro'], summary: 'Mantém histórico cronológico auditável de todas as entradas e saídas.' },
  { code: 'MOD-0516', domain: 'Financeiro & Fiscal', label: 'Exportação Contábil Mensal', keys: ['exportacao contabil', 'contador', 'fechamento mes'], summary: 'Empacota receitas, despesas e folha prontos para envio ao escritório contábil.' },

  // CRM, Agenda & Site (16)
  { code: 'MOD-0601', domain: 'CRM, Agenda & Site', label: 'Catálogo Online com Pedido WhatsApp', keys: ['catalogo', 'site', 'cardapio', 'pedido whatsapp'], summary: 'Publica vitrine responsiva com carrinho e envio imediato do pedido para seu WhatsApp.' },
  { code: 'MOD-0602', domain: 'CRM, Agenda & Site', label: 'Agendamento de Horários Online', keys: ['agendamento', 'agenda', 'horario', 'reserva', 'consulta'], summary: 'Organiza horários disponíveis por profissional com confirmação automática.' },
  { code: 'MOD-0603', domain: 'CRM, Agenda & Site', label: 'Funil de Vendas Kanban', keys: ['funil', 'kanban', 'crm', 'oportunidade', 'lead'], summary: 'Acompanha clientes da prospecção até o fechamento visualizando valores em negociação.' },
  { code: 'MOD-0604', domain: 'CRM, Agenda & Site', label: 'Checkout Transparente com Link', keys: ['checkout', 'link pagamento', 'pagar online'], summary: 'Gera página rápida de fechamento de pedido com resumo e pagamento integrado.' },
  { code: 'MOD-0605', domain: 'CRM, Agenda & Site', label: 'Landing Page de Alta Conversão', keys: ['landing page', 'pagina vendas', 'site institucional', 'captura'], summary: 'Estrutura página moderna com benefícios, prova social e botão de ação imediata.' },
  { code: 'MOD-0606', domain: 'CRM, Agenda & Site', label: 'Portal do Cliente com Login', keys: ['portal cliente', 'area cliente', 'acesso'], summary: 'Área exclusiva para o cliente acompanhar pedidos, contratos e histórico.' },
  { code: 'MOD-0607', domain: 'CRM, Agenda & Site', label: 'Programa de Fidelidade Cashback', keys: ['fidelidade', 'cashback', 'pontos', 'recompensa'], summary: 'Premia compras recorrentes incentivando o retorno automático dos clientes.' },
  { code: 'MOD-0608', domain: 'CRM, Agenda & Site', label: 'Pesquisa de Satisfação NPS', keys: ['nps', 'avaliacao', 'satisfacao', 'feedback'], summary: 'Coleta nota de 0 a 10 após o atendimento gerando indicador de qualidade.' },
  { code: 'MOD-0609', domain: 'CRM, Agenda & Site', label: 'Orçamento Online Aprovável', keys: ['orcamento', 'proposta', 'os', 'ordem de servico'], summary: 'Envia proposta detalhada com validade, garantia e aprovação em um clique.' },
  { code: 'MOD-0610', domain: 'CRM, Agenda & Site', label: 'Galeria Portfólio Responsiva', keys: ['portfolio', 'galeria', 'fotos trabalhos'], summary: 'Exibe antes e depois, projetos entregues e catálogo visual em alta definição.' },
  { code: 'MOD-0611', domain: 'CRM, Agenda & Site', label: 'Blog Institucional Otimizado SEO', keys: ['blog', 'seo', 'artigos', 'google'], summary: 'Publica conteúdos indexáveis para atrair clientes orgânicos pelo Google.' },
  { code: 'MOD-0612', domain: 'CRM, Agenda & Site', label: 'Captura de Leads e Formulário', keys: ['lead', 'formulario', 'cadastro cliente', 'contato'], summary: 'Salva contatos interessados com origem, telefone e necessidade imediata.' },
  { code: 'MOD-0613', domain: 'CRM, Agenda & Site', label: 'Botão Flutuante WhatsApp Direto', keys: ['whatsapp', 'atendimento direto', 'botao whatsapp'], summary: 'Conecta visitantes diretamente ao seu WhatsApp com mensagem pré-preenchida.' },
  { code: 'MOD-0614', domain: 'CRM, Agenda & Site', label: 'Painel de Metas da Equipe', keys: ['meta equipe', 'ranking', 'desempenho'], summary: 'Acompanha progresso diário de vendas e atendimentos por vendedor.' },
  { code: 'MOD-0615', domain: 'CRM, Agenda & Site', label: 'Cupons de Desconto Sazonais', keys: ['cupom', 'codigo promocional', 'campanha'], summary: 'Cria códigos de desconto por porcentagem ou valor fixo com prazo de validade.' },
  { code: 'MOD-0616', domain: 'CRM, Agenda & Site', label: 'Certificado e Garantia Digital', keys: ['certificado', 'garantia', 'termo', 'digital'], summary: 'Emite comprovante digital de garantia ou conclusão de serviço com código único.' },
] as const;

const INTENT_ANGLES = [
  { id: 'overview', prefix: 'Como funciona', verb: 'Explicar funcionamento' },
  { id: 'create', prefix: 'Criar sistema de', verb: 'Gerar e abrir na aba Preview' },
  { id: 'rules', prefix: 'Regras e cálculos de', verb: 'Detalhar fórmulas e regras' },
  { id: 'setup', prefix: 'Como configurar', verb: 'Guia passo a passo' },
  { id: 'benefits', prefix: 'Vantagens de usar', verb: 'Benefícios práticos' },
  { id: 'errors', prefix: 'Como resolver erros em', verb: 'Diagnóstico operacional' },
  { id: 'checklist', prefix: 'Checklist diário de', verb: 'Rotina recomendada' },
  { id: 'integration', prefix: 'Como integrar ao caixa/folha', verb: 'Integração entre módulos' },
  { id: 'mobile', prefix: 'Usar pelo celular', verb: 'Operação mobile e voz' },
  { id: 'reports', prefix: 'Relatórios e auditoria de', verb: 'Indicadores e fechamento' },
  { id: 'pricing', prefix: 'Liberação e acesso para', verb: 'Plano e desbloqueio' },
  { id: 'backup', prefix: 'Salvar e exportar dados de', verb: 'Backup e segurança' },
  { id: 'team', prefix: 'Treinar equipe em', verb: 'Boas práticas operacionais' },
  { id: 'custom', prefix: 'Personalizar layout e cor de', verb: 'Edição na Dashboard' },
  { id: 'link', prefix: 'Gerar link compartilhável de', verb: 'Publicação com link único' },
  { id: 'voice', prefix: 'Controlar por voz', verb: 'Comandos rápidos ao Jhon' },
  { id: 'audit', prefix: 'Conferência e auditoria de', verb: 'Prevenção de falhas' },
  { id: 'tax', prefix: 'Impacto fiscal e trabalhista em', verb: 'Conformidade e encargos' },
  { id: 'fast', prefix: 'Atalho rápido para', verb: 'Agilidade no atendimento' },
  { id: 'scale', prefix: 'Usar em múltiplas filiais', verb: 'Operação multi-loja' },
  { id: 'offline', prefix: 'Modo contingência sem internet', verb: 'Operação contínua' },
  { id: 'whatsapp', prefix: 'Enviar resumo no WhatsApp de', verb: 'Compartilhamento instantâneo' },
  { id: 'demo', prefix: 'Ver modelo pronto de', verb: 'Abrir catálogo de modelos' },
  { id: 'start', prefix: 'Por onde começar com', verb: 'Implantação inicial' },
  { id: 'margin', prefix: 'Como aumentar lucro com', verb: 'Ganho de eficiência' },
  { id: 'security', prefix: 'Proteger acesso com senha em', verb: 'Controle de permissão' },
  { id: 'alert', prefix: 'Alertas automáticos de', verb: 'Monitoramento preventivo' },
  { id: 'history', prefix: 'Consultar histórico de', verb: 'Memória persistente' },
  { id: 'print', prefix: 'Imprimir ou gerar PDF de', verb: 'Comprovantes e espelhos' },
  { id: 'clt', prefix: 'Adequação trabalhista para', verb: 'Normas e tolerâncias' },
  { id: 'pix', prefix: 'Receber com PIX no fluxo de', verb: 'Conciliação imediata' },
  { id: 'inventory', prefix: 'Baixa automática vinculada a', verb: 'Movimentação sincronizada' },
  { id: 'crm', prefix: 'Fidelizar clientes com', verb: 'Recorrência e pós-venda' },
  { id: 'schedule', prefix: 'Organizar horários e turnos em', verb: 'Planejamento de escala' },
  { id: 'dash', prefix: 'Editar textos e cores na Dashboard de', verb: 'Customização visual' },
  { id: 'compare', prefix: 'Comparar resultados usando', verb: 'Análise mensal' },
  { id: 'daily', prefix: 'Rotina de abertura e fechamento em', verb: 'Operação diária' },
  { id: 'support', prefix: 'Suporte técnico do administrador para', verb: 'Atendimento Raimundo Netto' },
  { id: 'limit', prefix: 'Quantas funções cabem em', verb: 'Capacidade modular (11.520)' },
  { id: 'sync', prefix: 'Sincronização em nuvem para', verb: 'Firebase em tempo real' },
  { id: 'edit', prefix: 'Alterar regras via microfone admin em', verb: 'Configuração por voz' },
  { id: 'export', prefix: 'Exportar código HTML5 de', verb: 'Código aberto autocontido' },
  { id: 'faq', prefix: 'Dúvida frequente sobre', verb: 'Resposta direta' },
  { id: 'launch', prefix: 'Colocar no ar hoje mesmo', verb: 'Publicação imediata' },
] as const;

// 25 setores × 96 módulos × 44 intenções = 105.600 perguntas e respostas indexadas!
export const TOTAL_MATRIX_QA_COUNT =
  SECTORS.length * MODULES_CATALOG.length * INTENT_ANGLES.length;

interface CuratedQa {
  id: string;
  patterns: RegExp[];
  keywords: string[];
  answer: string;
  action?: BackupKbQueryResult['action'];
  category: string;
}

const CURATED_CORE_QA: CuratedQa[] = [
  {
    id: 'core_identity',
    patterns: [/\b(quem e voce|qual (o )?seu nome|como voce se chama|se apresente|voce e o jhon)\b/i],
    keywords: ['nome', 'jhon', 'robo', 'holografico', 'quem'],
    answer:
      'Eu sou o Jhon (versão Dezembro 2026), seu robô holográfico 3D em tempo real. Respondo por voz ultrarrápida multi-API, faço pesquisa web atualizada, toco Rádio, Música e TV ao Vivo com Pontos Turísticos 3D dentro da aba de mídia, crio sites e sistemas completos e só abro abas quando você mandar.',
    category: 'Identidade',
  },
  {
    id: 'core_updates_2026',
    patterns: [/\b(atualizac|novidad|versao|sobre o jhon|sobre voce|o que tem de novo|sobre ele)\b/i],
    keywords: ['atualizacoes', 'novidades', 'versao', 'jhon', 'melhorias', 'recursos'],
    answer:
      'Estou na atualização de Dezembro de 2026! Agora respondo em milissegundos via corrida paralela Gemini + APIs Custom de áudio, só falo quando você pergunta, nunca abro a aba de resposta sem sua ordem e organizei Rádio, Música, TV e Pontos Turísticos 3D dentro da aba de mídia, com busca web ao vivo inclusive para notícias e eleições.',
    category: 'Atualizações do Jhon',
  },
  {
    id: 'core_greeting',
    patterns: [/^\s*(oi|ola|bom dia|boa tarde|boa noite|e ai|tudo bem|fala jhon|oi jhon)[!.,?\s]*$/i],
    keywords: ['oi', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'tudo bem'],
    answer:
      'Olá! Aqui é o Jhon. Estou pronto em alta velocidade para conversar, pesquisar na web ou abrir TV, Rádio, Pontos Turísticos e sistemas quando você pedir.',
    category: 'Saudação',
  },
  {
    id: 'core_tourism',
    patterns: [/\b(abrir|abre|abra|mostra|mostre|mostrar|ver)\b.*\b(ponto turistico|pontos turisticos|turismo)\b/i],
    keywords: ['pontos', 'turisticos', 'turismo', 'globo', 'viagem'],
    answer:
      'Abri os Pontos Turísticos 3D dentro da aba de Rádio, Música e Vídeos para você explorar sem poluir a tela.',
    action: 'open_tourism',
    category: 'Pontos Turísticos',
  },
  {
    id: 'core_tv_showcase_show',
    patterns: [/\b(abrir|abre|abra|mostra|mostre|mostrar|coloca|coloque|ativa|ative)\b.*\b(flutuante da tv|tv flutuante|miniatura da tv)\b/i],
    keywords: ['flutuante', 'tv', 'miniatura', 'mostrar'],
    answer:
      'Mostrei a miniatura flutuante da TV na tela principal conforme você pediu.',
    action: 'open_tv_showcase',
    category: 'TV Flutuante',
  },
  {
    id: 'core_tv_showcase_hide',
    patterns: [/\b(tira|tirar|tire|fecha|fechar|feche|oculta|ocultar|esconde|esconder)\b.*\b(flutuante da tv|tv flutuante|miniatura da tv)\b/i],
    keywords: ['tirar', 'fechar', 'ocultar', 'flutuante', 'tv'],
    answer:
      'Ocultei o flutuante da TV da tela principal. Ele continua disponível dentro da aba TV ao Vivo.',
    action: 'close_tv_showcase',
    category: 'TV Flutuante',
  },
  {
    id: 'core_response_tab',
    patterns: [/\b(abrir|abre|abra|mostra|mostre|mostrar|ver)\b.*\b(aba de resposta|painel de resposta|ultima resposta)\b/i],
    keywords: ['aba', 'resposta', 'historico'],
    answer:
      'Abri a aba de resposta para você acompanhar o texto e histórico completo.',
    action: 'open_response',
    category: 'Aba de Resposta',
  },
  {
    id: 'core_gps',
    patterns: [/\b(abrir|abre|abra|mostra|mostre|mostrar|ver|ir para|onde estou)\b.*\b(gps|mapa|localizacao)\b/i],
    keywords: ['gps', 'mapa', 'localizacao', 'coordenadas', 'onde'],
    answer:
      'Pronto! Abri o mapa GPS ao vivo na aba Preview para você acompanhar sua localização e explorar endereços.',
    action: 'open_gps',
    category: 'Ferramenta GPS',
  },
  {
    id: 'core_templates',
    patterns: [/\b(abrir|abre|abra|mostra|mostre|mostrar|ver)\b.*\b(modelos|templates|catalogo)\b/i],
    keywords: ['modelos', 'templates', 'opcoes', 'gerenciamento', 'catalogo'],
    answer:
      'Abri o catálogo com modelos prontos de sites e mais de 11 mil combinações gerenciais de PDV, fechamento de horário, ponto eletrônico, estoque e folha de pagamento para você escolher e publicar na hora.',
    action: 'open_templates',
    category: 'Catálogo de Modelos',
  },
  {
    id: 'core_studio',
    patterns: [/\b(abrir|abre|abra|mostra|mostre|mostrar)\b.*\b(estudio|editor de foto|editor de video)\b/i, /\b(editar foto|editar video)\b/i],
    keywords: ['estudio', 'foto', 'video', 'editar', 'imagem', 'filtro'],
    answer:
      'Abri o Estúdio Editor de Foto e Vídeo para você ajustar brilho, contraste, saturação, textos e efeitos na sua mídia.',
    action: 'open_studio',
    category: 'Estúdio Foto/Vídeo',
  },
  {
    id: 'core_memory',
    patterns: [/\b(abrir|abre|abra|mostra|mostre|mostrar|ver)\b.*\b(memoria|historico|backup|banco do jhon|conversas salvas)\b/i],
    keywords: ['memoria', 'historico', 'backup', 'banco', 'conversas', 'pesquisas'],
    answer:
      'Abri a aba Banco Jhon e Memória! Lá você acessa o histórico de conversas, criações salvas, backup JSON e o banco de 105.600 perguntas e respostas offline.',
    action: 'open_memory',
    category: 'Memória & Backup',
  },
  {
    id: 'core_close',
    patterns: [/\b(fechar|fecha|esconder|ocultar)\b.*\b(aba|painel|terminal|janela|workspace)\b/i],
    keywords: ['fechar', 'aba', 'painel', 'terminal'],
    answer:
      'Pronto, fechei o painel lateral para deixar apenas o holograma na tela. É só falar quando quiser abrir novamente.',
    action: 'close_workspace',
    category: 'Controle de Tela',
  },
  {
    id: 'core_pix_unlock',
    patterns: [/\b(pix|pagar|pagamento|liberar|desbloquear|senha|whatsapp|plano|valor|preco|limite|pesquisa)\b/i],
    keywords: ['pix', 'pagamento', 'liberar', 'whatsapp', 'senha', 'limite', 'raimundo'],
    answer:
      'Você tem pesquisas gratuitas liberadas inicialmente e pode desbloquear o pacote completo de gerenciamento via PIX para a Conta Caixa (chave CPF configurada pelo administrador Raimundo Netto) enviando o comprovante no WhatsApp cadastrado para receber sua senha de liberação.',
    category: 'Liberação & Planos',
  },
  {
    id: 'core_admin_voice',
    patterns: [/\b(painel admin|administrador|raimundo|configurar robo|microfone de configuracao)\b/i],
    keywords: ['admin', 'administrador', 'raimundo', 'configurar', 'microfone', 'banco'],
    answer:
      'No botão do administrador Raimundo Netto no canto superior direito, você entra no Painel Master, configura usuários, bloqueios, senhas de WhatsApp, exporta o projeto para a Vercel e usa o Microfone de Configuração para atualizar o nome, visual 3D, regras e personalidade do Jhon direto no banco de dados.',
    category: 'Painel Administrador',
  },
  {
    id: 'core_capabilities',
    patterns: [/\b(o que voce faz|quais funcoes|como usar|ajuda|comandos|ferramentas)\b/i],
    keywords: ['funcoes', 'faz', 'ajuda', 'comandos', 'ferramentas'],
    answer:
      'Posso responder em milissegundos por voz ou texto, pesquisar notícias e eleições na web, tocar Rádio, Música, TV e Pontos Turísticos 3D na aba de mídia, criar sites e sistemas completos (PDV, ponto, folha, estoque), buscar fotos de cidades, abrir GPS e editar fotos/vídeos.',
    category: 'Guia Rápido',
  },
];

const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das',
  'em', 'no', 'na', 'nos', 'nas', 'por', 'para', 'pra', 'com', 'sem', 'sob', 'sobre',
  'e', 'ou', 'que', 'qual', 'quais', 'como', 'quando', 'onde', 'porque', 'por que',
  'me', 'te', 'se', 'lhe', 'eu', 'voce', 'vc', 'ele', 'ela', 'nos', 'eles', 'meu', 'minha',
  'seu', 'sua', 'esse', 'essa', 'isso', 'este', 'esta', 'isto', 'aqui', 'la', 'jhon',
  'fazer', 'faz', 'quero', 'preciso', 'gostaria', 'pode', 'favor', 'agora', 'hoje', 'ja',
  'ser', 'estar', 'ter', 'haver', 'ao', 'aos', 'pelo', 'pela', 'mais', 'muito',
]);

export function normalizeKbText(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeKbText(text: string): string[] {
  const norm = normalizeKbText(text);
  if (!norm) return [];
  return Array.from(
    new Set(
      norm
        .split(' ')
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !STOPWORDS.has(t)),
    ),
  );
}

// Persistent Learned + Custom Cache (safe in both Node/Express and Vercel serverless /tmp)
function getCacheFilePath(): string {
  const isVercel = Boolean(process.env.VERCEL || process.env.NOW_REGION);
  if (isVercel) {
    return '/tmp/jhon-learned-cache.json';
  }
  return path.join(process.cwd(), 'data', 'jhon-learned-cache.json');
}

interface PersistedCacheShape {
  learned: LearnedQaEntry[];
  custom: LearnedQaEntry[];
  manualBankOnly?: boolean;
}

const learnedEntries: LearnedQaEntry[] = [];
const customEntries: LearnedQaEntry[] = [];
let cacheLoaded = false;
let manualBankOnly = false;

function ensureCacheLoaded(): void {
  if (cacheLoaded) return;
  cacheLoaded = true;
  try {
    const filePath = getCacheFilePath();
    if (!fs.existsSync(filePath)) return;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedCacheShape>;
    // Keep Gemini + Multi-API cluster active by default (ignore legacy manualBankOnly locks)
    manualBankOnly = false;
    routerMode = 'gemini-api';
    if (Array.isArray(parsed.learned)) {
      for (const item of parsed.learned.slice(0, 4000)) {
        if (item && typeof item.question === 'string' && typeof item.answer === 'string') {
          learnedEntries.push(item);
        }
      }
    }
    if (Array.isArray(parsed.custom)) {
      for (const item of parsed.custom.slice(0, 1000)) {
        if (item && typeof item.question === 'string' && typeof item.answer === 'string') {
          customEntries.push(item);
        }
      }
    }
  } catch {
    // Non-fatal if cache cannot be read
  }
}

function persistCacheSafe(): void {
  try {
    const filePath = getCacheFilePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const payload: PersistedCacheShape = {
      learned: learnedEntries.slice(0, 4000),
      custom: customEntries.slice(0, 1000),
      manualBankOnly,
    };
    fs.writeFileSync(filePath, JSON.stringify(payload), 'utf8');
  } catch {
    // Non-fatal on read-only environments
  }
}

// API Status & Auto-Redirect Router State
const COOLDOWN_MS = 45_000; // 45 seconds before auto-probing Gemini API again
let routerMode: RobotSourceMode = 'gemini-api';
let cooldownUntilMs = 0;
let lastErrorMsg: string | null = null;
let lastSuccessAtMs: number | null = null;
let lastFailureAtMs: number | null = null;

export function setManualBankMode(_enabled: boolean): ApiRouterStatus {
  ensureCacheLoaded();
  manualBankOnly = false;
  routerMode = 'gemini-api';
  cooldownUntilMs = 0;
  lastErrorMsg = null;
  resetAllPoolCooldowns();
  persistCacheSafe();
  return getApiRouterStatus();
}

export function markGeminiSuccess(): void {
  ensureCacheLoaded();
  manualBankOnly = false;
  routerMode = 'gemini-api';
  cooldownUntilMs = 0;
  lastErrorMsg = null;
  lastSuccessAtMs = Date.now();
  persistCacheSafe();
}

export function markGeminiFailure(message: string): void {
  ensureCacheLoaded();
  routerMode = 'backup-kb';
  lastFailureAtMs = Date.now();
  lastErrorMsg = message;
  cooldownUntilMs = Date.now() + COOLDOWN_MS;
}

export function forceResetApiCooldown(): void {
  ensureCacheLoaded();
  manualBankOnly = false;
  cooldownUntilMs = 0;
  lastErrorMsg = null;
  routerMode = 'gemini-api';
  resetAllPoolCooldowns();
}

export function shouldTryGeminiApi(): boolean {
  ensureCacheLoaded();
  const geminiSlots = getConfiguredGeminiSlots();
  if (geminiSlots.length === 0) return false;
  if (geminiSlots.some((s) => isPoolSlotReady(s.id))) return true;
  if (routerMode === 'gemini-api') return true;
  if (Date.now() >= cooldownUntilMs) {
    return true;
  }
  return false;
}

export function getApiRouterStatus(): ApiRouterStatus {
  ensureCacheLoaded();
  const now = Date.now();
  const trying = shouldTryGeminiApi();
  const pool = getPoolNodesSummary();
  const remaining =
    routerMode === 'backup-kb' && cooldownUntilMs > now && !trying
      ? Math.ceil((cooldownUntilMs - now) / 1000)
      : 0;
  const activeMode: RobotSourceMode =
    trying || pool.healthyApiNodesCount > 0 ? 'gemini-api' : routerMode;
  const activeProviderLabel = trying
    ? pool.customApisCount > 0
      ? `Gemini (${pool.geminiKeysCount}) + ${pool.customApisCount} Custom APIs`
      : `Gemini (${pool.geminiKeysCount} chave${pool.geminiKeysCount === 1 ? '' : 's'})`
    : pool.customApisCount > 0 && pool.healthyApiNodesCount > 0
      ? `Cluster Custom Ativo (${pool.healthyApiNodesCount}/${pool.customApisCount} APIs)`
      : 'Varredura Multi-API + Banco 105k';
  return {
    mode: activeMode,
    manualBankOnly: false,
    shouldTryGemini: trying,
    cooldownUntilMs,
    cooldownRemainingSec: remaining,
    lastError: lastErrorMsg,
    lastSuccessAtMs,
    lastFailureAtMs,
    matrixEntriesCount: TOTAL_MATRIX_QA_COUNT,
    learnedEntriesCount: learnedEntries.length,
    customEntriesCount: customEntries.length,
    totalIndexedCount:
      TOTAL_MATRIX_QA_COUNT +
      CURATED_CORE_QA.length +
      learnedEntries.length +
      customEntries.length,
    geminiKeysCount: pool.geminiKeysCount,
    customApisCount: pool.customApisCount,
    totalApiNodesCount: pool.totalApiNodesCount,
    healthyApiNodesCount: pool.healthyApiNodesCount,
    activeProviderLabel,
    apiNodes: pool.nodes,
  };
}

export function recordLearnedQa(params: {
  question: string;
  answer: string;
  action?: LearnedQaEntry['action'];
  links?: KbLink[];
  category?: string;
}): void {
  ensureCacheLoaded();
  const q = params.question.trim();
  const a = params.answer.trim();
  if (q.length < 3 || a.length < 4) return;
  if (/cota di[áa]ria gratuita|chave gemini api|erro ao processar/i.test(a)) {
    return;
  }
  const norm = normalizeKbText(q);
  const tokens = tokenizeKbText(q);
  if (!norm || tokens.length === 0) return;

  const existingIdx = learnedEntries.findIndex(
    (e) => e.normalizedQuestion === norm,
  );
  if (existingIdx >= 0) {
    learnedEntries[existingIdx] = {
      ...learnedEntries[existingIdx],
      answer: a.slice(0, 3500),
      action: params.action ?? learnedEntries[existingIdx].action,
      links: params.links?.slice(0, 8) ?? learnedEntries[existingIdx].links,
      createdAtMs: Date.now(),
      hits: learnedEntries[existingIdx].hits + 1,
    };
  } else {
    learnedEntries.unshift({
      id: `lrn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      question: q.slice(0, 400),
      normalizedQuestion: norm,
      tokens,
      answer: a.slice(0, 3500),
      action: params.action ?? null,
      links: params.links?.slice(0, 8),
      category: params.category || 'Pesquisa Gemini Salva',
      createdAtMs: Date.now(),
      hits: 1,
    });
    if (learnedEntries.length > 4000) {
      learnedEntries.length = 4000;
    }
  }
  persistCacheSafe();
}

export function addCustomKbEntry(params: {
  question: string;
  answer: string;
  category?: string;
}): LearnedQaEntry {
  ensureCacheLoaded();
  const q = params.question.trim().slice(0, 400);
  const a = params.answer.trim().slice(0, 3500);
  if (!q || !a) {
    throw new Error('Pergunta e resposta são obrigatórias.');
  }
  const entry: LearnedQaEntry = {
    id: `cst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    question: q,
    normalizedQuestion: normalizeKbText(q),
    tokens: tokenizeKbText(q),
    answer: a,
    category: params.category?.trim().slice(0, 60) || 'Treinamento Admin',
    createdAtMs: Date.now(),
    hits: 0,
  };
  customEntries.unshift(entry);
  if (customEntries.length > 1000) {
    customEntries.length = 1000;
  }
  persistCacheSafe();
  return entry;
}

export function listRecentCacheEntries(limitCount = 40): {
  custom: LearnedQaEntry[];
  learned: LearnedQaEntry[];
} {
  ensureCacheLoaded();
  return {
    custom: customEntries.slice(0, limitCount),
    learned: learnedEntries.slice(0, limitCount),
  };
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOfflineInteractiveSystemHtml(params: {
  title: string;
  sectorLabel: string;
  modules: Array<(typeof MODULES_CATALOG)[number]>;
  robotName: string;
}): string {
  const safeTitle = escapeHtml(params.title);
  const safeSector = escapeHtml(params.sectorLabel);
  const safeRobot = escapeHtml(params.robotName);
  const modCards = params.modules
    .slice(0, 6)
    .map(
      (m) => `<div class="card">
        <span class="badge">${escapeHtml(m.code)} · ${escapeHtml(m.domain)}</span>
        <h3>${escapeHtml(m.label)}</h3>
        <p>${escapeHtml(m.summary)}</p>
      </div>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  body { background: #050914; color: #f1f5f9; min-height: 100vh; padding: 24px; }
  .wrap { max-width: 980px; margin: 0 auto; display: grid; gap: 18px; }
  header { background: linear-gradient(135deg, #0b162e, #081022); border: 1px solid rgba(56,189,248,0.35); border-radius: 16px; padding: 22px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; align-items: center; }
  h1 { font-size: 1.45rem; color: #ffffff; }
  .sub { font-size: 0.88rem; color: #94a3b8; margin-top: 4px; }
  .pill { background: rgba(16,185,129,0.18); border: 1px solid rgba(16,185,129,0.45); color: #a7f3d0; padding: 6px 12px; border-radius: 999px; font-size: 0.78rem; font-weight: 600; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
  .card { background: #0b1222; border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 16px; display: grid; gap: 8px; }
  .badge { font-size: 0.72rem; color: #38bdf8; font-weight: 600; }
  .card h3 { font-size: 1rem; color: #fff; }
  .card p { font-size: 0.84rem; color: #cbd5e1; line-height: 1.45; }
  .box { background: #0b1222; border: 1px solid rgba(56,189,248,0.28); border-radius: 14px; padding: 18px; display: grid; gap: 12px; }
  .row { display: flex; flex-wrap: wrap; gap: 10px; }
  input, button { height: 40px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.14); padding: 0 12px; font-size: 0.88rem; }
  input { background: #040812; color: #fff; flex: 1; min-width: 170px; }
  button { background: #38bdf8; color: #04101d; font-weight: 700; cursor: pointer; border: none; padding: 0 18px; }
  table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
  th, td { text-align: left; padding: 9px 8px; border-bottom: 1px solid rgba(255,255,255,0.08); }
  th { color: #94a3b8; font-size: 0.76rem; text-transform: uppercase; }
  footer { text-align: center; color: #64748b; font-size: 0.78rem; padding-top: 8px; }
</style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>${safeTitle}</h1>
        <p class="sub">Setor: ${safeSector} • Criado pelo Banco Local Inteligente do ${safeRobot}</p>
      </div>
      <span class="pill">Operação Ativa • Editável na Dashboard</span>
    </header>

    <section class="grid">${modCards}</section>

    <section class="box">
      <h2>Simulador Operacional Rápido</h2>
      <div class="row">
        <input id="itemInput" type="text" placeholder="Descrição do lançamento, item ou colaborador..." />
        <input id="valInput" type="number" placeholder="Valor R$" />
        <button type="button" onclick="addRow()">Adicionar Lançamento</button>
      </div>
      <table>
        <thead><tr><th>Descrição</th><th>Status</th><th>Valor</th></tr></thead>
        <tbody id="rows">
          <tr><td>Operação Padrão ${safeSector}</td><td>Ativo</td><td>R$ 250,00</td></tr>
        </tbody>
      </table>
      <p class="sub">Total acumulado: <strong id="total">R$ 250,00</strong></p>
    </section>

    <footer>${safeTitle} • Sistema pronto e editável pelo painel Dashboard</footer>
  </div>
  <script>
    var total = 250;
    function addRow() {
      var d = document.getElementById('itemInput').value.trim() || 'Novo lançamento';
      var v = parseFloat(document.getElementById('valInput').value) || 0;
      total += v;
      var tr = document.createElement('tr');
      tr.innerHTML = '<td>' + d.replace(/</g,'&lt;') + '</td><td>Concluído</td><td>R$ ' + v.toFixed(2).replace('.', ',') + '</td>';
      document.getElementById('rows').appendChild(tr);
      document.getElementById('total').textContent = 'R$ ' + total.toFixed(2).replace('.', ',');
      document.getElementById('itemInput').value = '';
      document.getElementById('valInput').value = '';
    }
  </script>
</body>
</html>`;
}

function tryEvalQuickMathOrTime(normQuery: string): string | null {
  if (/\b(que horas sao|hora atual|horario agora|me diga a hora)\b/.test(normQuery)) {
    const nowBr = new Date().toLocaleTimeString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
    });
    return `Agora são ${nowBr} no horário de Brasília.`;
  }
  if (/\b(que dia e hoje|data de hoje|qual a data)\b/.test(normQuery)) {
    const todayBr = new Date().toLocaleDateString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    return `Hoje é ${todayBr}.`;
  }
  const mathMatch = normQuery.match(
    /(?:quanto e|calcule|soma|resultado de)?\s*(\d+(?:[.,]\d+)?)\s*(\+|mais|-|menos|\*|x|vezes|\/|dividido por)\s*(\d+(?:[.,]\d+)?)/,
  );
  if (mathMatch) {
    const a = Number(mathMatch[1].replace(',', '.'));
    const op = mathMatch[2];
    const b = Number(mathMatch[3].replace(',', '.'));
    if (Number.isFinite(a) && Number.isFinite(b)) {
      let res: number | null = null;
      if (op === '+' || op === 'mais') res = a + b;
      else if (op === '-' || op === 'menos') res = a - b;
      else if (op === '*' || op === 'x' || op === 'vezes') res = a * b;
      else if ((op === '/' || op === 'dividido por') && b !== 0) res = a / b;
      if (res !== null) {
        const formatted = Number.isInteger(res)
          ? String(res)
          : res.toFixed(2).replace('.', ',');
        return `O resultado desse cálculo é ${formatted}.`;
      }
    }
  }
  return null;
}

function scoreSimilarity(queryTokens: string[], entryTokens: string[]): number {
  if (queryTokens.length === 0 || entryTokens.length === 0) return 0;
  const entrySet = new Set(entryTokens);
  let overlap = 0;
  for (const t of queryTokens) {
    if (entrySet.has(t)) overlap++;
  }
  if (overlap === 0) return 0;
  return overlap / Math.max(queryTokens.length, Math.min(entryTokens.length, queryTokens.length + 2));
}

export async function queryJhonBackupKb(params: {
  queryText: string;
  robotName?: string;
  userLocation?: { lat: number; lng: number };
}): Promise<BackupKbQueryResult> {
  ensureCacheLoaded();
  const robotName = params.robotName?.trim() || 'Jhon';
  const rawQuery = params.queryText.trim();
  const norm = normalizeKbText(rawQuery);
  const tokens = tokenizeKbText(rawQuery);

  // 1. Live Google Maps / OpenStreetMap City Photo & GPS Place Search (independent of Gemini API!)
  const cityPhotoMatch = rawQuery.match(
    /(?:fotos?|imagens?|mostrar|ver|buscar|lugar|cidade)\s+(?:de|da|do|em|sobre)\s+([a-zA-ZÀ-ÿ0-9\s,.-]{2,80})/i,
  );
  if (
    cityPhotoMatch &&
    /\b(foto|fotos|imagem|imagens|cidade|turismo|ponto turistico)\b/i.test(norm)
  ) {
    const cityQuery = cityPhotoMatch[1].trim();
    try {
      const citySearchResult = await searchCityPhotosAndPlace(
        cityQuery,
        params.userLocation,
      );
      return {
        replyText: citySearchResult.quotaExceeded
          ? 'O limite de consultas do Google Maps foi atingido no momento.'
          : `Encontrei ${citySearchResult.photos.length} fotos e a localização de ${citySearchResult.placeName} na aba Preview.`,
        workspaceArtifact: null,
        citySearchResult,
        links: [],
        action: 'open_photos',
        activeRouter: 'backup-kb-maps',
        matchedCategory: 'Fotos & Cidades',
      };
    } catch {
      // Fallback to standard KB lookup if Places fails
    }
  }

  const gpsPlaceMatch = rawQuery.match(
    /(?:gps\s+(?:de|da|do|em|para)|localiza[çc][ãa]o\s+(?:de|da|do|em)|onde\s+fica|coordenadas\s+(?:de|da|do)|endere[çc]o\s+(?:de|da|do))\s+([a-zA-ZÀ-ÿ0-9\s,.-]{2,90})/i,
  );
  if (
    gpsPlaceMatch?.[1]?.trim() &&
    /\b(gps|mapa|localizac|onde fica|coordenad|enderec|rota)\b/i.test(norm)
  ) {
    const placeQuery = gpsPlaceMatch[1].replace(/[?!.]+$/g, '').trim();
    try {
      const citySearchResult = await searchCityPhotosAndPlace(
        placeQuery,
        params.userLocation,
      );
      return {
        replyText: citySearchResult.location
          ? `Localizei ${citySearchResult.placeName} (${citySearchResult.formattedAddress || 'no mapa'}) e abri o GPS ao vivo na aba Preview.`
          : `Abri o GPS ao vivo para você consultar ${placeQuery}.`,
        workspaceArtifact: null,
        citySearchResult,
        links: citySearchResult.googleMapsUri
          ? [{ title: `Ver ${citySearchResult.placeName} no Maps`, uri: citySearchResult.googleMapsUri }]
          : [],
        action: 'open_gps',
        activeRouter: 'multi-api-gps',
        matchedCategory: 'GPS & Localização',
      };
    } catch {
      // Continue
    }
  }

  // 1b. Live Radio / Music / TV Player commands
  const mediaIntent = detectMediaIntentFromText(rawQuery);
  if (mediaIntent) {
    let mediaCommand: MediaCommandPayload = {
      mode: mediaIntent.mode,
      action: mediaIntent.action,
      query: mediaIntent.query,
      orderedQueue: mediaIntent.orderedQueue,
      autoPlay: mediaIntent.action === 'play' || mediaIntent.action === 'open',
    };
    if (mediaIntent.action === 'play' || mediaIntent.action === 'open') {
      try {
        const resolved = await resolveMediaSearch({
          mode: mediaIntent.mode,
          query: mediaIntent.query,
          orderedQueue: mediaIntent.orderedQueue,
        });
        mediaCommand = {
          ...mediaCommand,
          items: resolved.items,
          providersUsed: resolved.providersUsed,
          hasYoutubeKey: resolved.hasYoutubeKey,
        };
      } catch {
        // Return command payload so client can still open player
      }
    }
    const modeLabel =
      mediaIntent.mode === 'tv'
        ? 'TV ao Vivo'
        : mediaIntent.mode === 'radio'
          ? 'Rádio ao Vivo'
          : 'Player de Música';
    const orderInfo =
      mediaIntent.orderedQueue && mediaIntent.orderedQueue.length > 1
        ? ` na ordem solicitada (${mediaIntent.orderedQueue.join(', ')})`
        : mediaIntent.query
          ? ` buscando "${mediaIntent.query}"`
          : '';
    const replyText =
      mediaIntent.action === 'pause'
        ? `Pausei o ${modeLabel} para você.`
        : mediaIntent.action === 'stop' || mediaIntent.action === 'close'
          ? `Fechei o ${modeLabel}.`
          : mediaIntent.action === 'next'
            ? `Avançando para a próxima opção no ${modeLabel}.`
            : mediaIntent.action === 'previous'
              ? `Voltando para a opção anterior no ${modeLabel}.`
              : `Abri o ${modeLabel}${orderInfo} e já estou tocando para você!`;

    return {
      replyText,
      workspaceArtifact: null,
      mediaCommand,
      links: [],
      action: 'open_media',
      activeRouter: 'backup-kb-media',
      matchedCategory: 'Rádio, Música & TV',
    };
  }

  // 2. Quick math / Brasília date & time
  const quickFact = tryEvalQuickMathOrTime(norm);
  if (quickFact) {
    return {
      replyText: quickFact,
      workspaceArtifact: null,
      links: [],
      action: null,
      activeRouter: 'backup-kb-utility',
      matchedCategory: 'Utilidade Rápida',
    };
  }

  // 3. Check Admin Custom Entries first
  let bestCustom: { entry: LearnedQaEntry; score: number } | null = null;
  for (const entry of customEntries) {
    const score =
      entry.normalizedQuestion === norm
        ? 1
        : scoreSimilarity(tokens, entry.tokens);
    if (score >= 0.45 && (!bestCustom || score > bestCustom.score)) {
      bestCustom = { entry, score };
    }
  }
  if (bestCustom) {
    bestCustom.entry.hits += 1;
    return {
      replyText: bestCustom.entry.answer,
      workspaceArtifact: null,
      links: bestCustom.entry.links ?? [],
      action: bestCustom.entry.action ?? null,
      activeRouter: 'backup-kb-custom',
      matchedCategory: bestCustom.entry.category,
    };
  }

  // 4. Check Learned Research Cache (exact/fuzzy answers previously cached from Gemini)
  let bestLearned: { entry: LearnedQaEntry; score: number } | null = null;
  for (const entry of learnedEntries) {
    const score =
      entry.normalizedQuestion === norm
        ? 1
        : scoreSimilarity(tokens, entry.tokens);
    if (score >= 0.5 && (!bestLearned || score > bestLearned.score)) {
      bestLearned = { entry, score };
    }
  }
  const hasExplicitActionOrder =
    /\b(abre|abrir|abra|mostra|mostrar|mostre|crie|criar|cria|faca|fazer|faz|monte|montar|construa|construir|gere|gerar|gera|toca|tocar|toque|liga|ligar|ligue|ativa|ativar|ative|coloca|colocar|coloque|bota|botar|bote|fecha|fechar|feche)\b/i.test(
      norm,
    ) &&
    !/\b(nao abre|nao abra|nao abrir|nao pode abrir|sem abrir|so com minha ordem)\b/i.test(
      norm,
    );

  if (bestLearned) {
    bestLearned.entry.hits += 1;
    return {
      replyText: bestLearned.entry.answer,
      workspaceArtifact: null,
      links: bestLearned.entry.links ?? [],
      action: hasExplicitActionOrder ? (bestLearned.entry.action ?? null) : null,
      activeRouter: 'backup-kb-learned',
      matchedCategory: bestLearned.entry.category,
    };
  }

  // 5. Check Curated Core App Actions & Knowledge
  for (const item of CURATED_CORE_QA) {
    if (item.patterns.some((re) => re.test(rawQuery) || re.test(norm))) {
      return {
        replyText: item.answer.replace(/Jhon/g, robotName),
        workspaceArtifact: null,
        links: [],
        action: item.action ?? null,
        activeRouter: 'backup-kb-core',
        matchedCategory: item.category,
      };
    }
  }

  // 5b. Live Open Multi-API Sweep BEFORE 105k business matrix when the query asks for live facts / web search
  const wantsBuildPreviewCheck =
    /\b(crie|criar|cria|faca|fazer|faz|monte|montar|construa|construir|gere|gerar|gera|desenvolva|desenvolver)\b/i.test(
      norm,
    ) &&
    /\b(site|sistema|pdv|folha|ponto|loja|painel|dashboard|app|aplicativo|pagina|calculadora)\b/i.test(
      norm,
    );
  const explicitLinksPanelOrder =
    /\b(abre|abrir|abra|mostra|mostrar|mostre)\b.*\b(aba\s+(?:de\s+)?links|painel\s+(?:de\s+)?links|os\s+links|terminal|aba\s+codigo)\b/i.test(
      norm,
    ) &&
    !/\b(nao abre|nao abra|nao abrir|sem abrir)\b/i.test(norm);
  const isLiveWebFactQuery =
    !wantsBuildPreviewCheck &&
    /\b(pesquis|busca|buscar|procure|clima|tempo|previsao|temperatura|dolar|euro|bitcoin|btc|ethereum|cripto|cotacao|cambio|feriado|feriados|cep|ddd|quem e|quem foi|o que e|historia de|capital de|biografia|significado|eleic)\b/i.test(
      norm,
    );

  if (isLiveWebFactQuery) {
    const liveSweep = await runOpenWebApiSweep({
      queryText: rawQuery,
      userLocation: params.userLocation,
    });
    if (liveSweep) {
      recordLearnedQa({
        question: rawQuery,
        answer: liveSweep.replyText,
        links: liveSweep.links,
        category: liveSweep.category,
      });
      return {
        replyText: liveSweep.replyText,
        workspaceArtifact:
          explicitLinksPanelOrder && liveSweep.links.length > 0
            ? {
                title: `Varredura Multi-API • ${rawQuery.slice(0, 60)}`,
                mode: 'links',
                summary: liveSweep.replyText,
                links: liveSweep.links,
              }
            : null,
        links: liveSweep.links,
        action:
          explicitLinksPanelOrder && liveSweep.links.length > 0
            ? 'open_workspace'
            : null,
        activeRouter: `multi-api-sweep:${liveSweep.providersUsed.join('+')}`,
        matchedCategory: liveSweep.category,
      };
    }
  }

  // 6. Check if user EXPLICITLY ordered to CREATE / BUILD a site or management system
  const wantsBuild =
    /\b(crie|criar|cria|faca|fazer|faz|monte|montar|construa|construir|gere|gerar|gera|desenvolva|desenvolver)\b/i.test(
      norm,
    ) &&
    /\b(site|sistema|pdv|folha|ponto|loja|painel|dashboard|app|aplicativo|pagina|calculadora)\b/i.test(
      norm,
    ) &&
    !/\b(nao abre|nao abra|nao abrir|nao pode abrir|sem abrir|so responde)\b/i.test(
      norm,
    );

  // Score Sector & Modules from the 105,600-entry matrix
  let matchedSector = SECTORS[SECTORS.length - 1];
  let bestSectorScore = 0;
  for (const sec of SECTORS) {
    let sc = 0;
    for (const k of sec.keys) {
      if (norm.includes(k)) sc += k.includes(' ') ? 3 : 2;
    }
    if (sc > bestSectorScore) {
      bestSectorScore = sc;
      matchedSector = sec;
    }
  }

  const scoredModules = MODULES_CATALOG.map((mod) => {
    let sc = 0;
    for (const k of mod.keys) {
      const nk = normalizeKbText(k);
      if (norm.includes(nk)) sc += nk.includes(' ') ? 4 : 2.5;
    }
    const modTokens = tokenizeKbText(`${mod.label} ${mod.domain}`);
    sc += scoreSimilarity(tokens, modTokens) * 3;
    return { mod, sc };
  })
    .filter((item) => item.sc > 0)
    .sort((a, b) => b.sc - a.sc);

  const topModules =
    scoredModules.length > 0
      ? scoredModules.slice(0, 6).map((s) => s.mod)
      : MODULES_CATALOG.filter(
          (m) =>
            m.code === 'MOD-0101' ||
            m.code === 'MOD-0104' ||
            m.code === 'MOD-0201' ||
            m.code === 'MOD-0304' ||
            m.code === 'MOD-0401' ||
            m.code === 'MOD-0501',
        );

  if (wantsBuild) {
    const leadMod = topModules[0];
    const title =
      bestSectorScore > 0
        ? `${matchedSector.label} • ${leadMod.label}`
        : `Sistema ${leadMod.label}`;
    const htmlContent = buildOfflineInteractiveSystemHtml({
      title,
      sectorLabel: matchedSector.label,
      modules: topModules,
      robotName,
    });
    const summary = `Construí o projeto "${title}" no banco local do ${robotName} com ${topModules.length} módulos ativos (${topModules.map((m) => m.label).join(', ')}). Você já pode testar ao vivo e editar textos, cores e WhatsApp na Dashboard.`;
    return {
      replyText: `Pronto! Criei ${title} usando meu banco de ferramentas e já abri na aba Preview com link editável na Dashboard.`,
      workspaceArtifact: {
        title,
        mode: 'preview',
        htmlContent,
        codeOrTerminal: htmlContent,
        summary,
        links: [],
      },
      links: [],
      action: 'open_workspace',
      activeRouter: 'backup-kb-builder',
      matchedCategory: `Construtor (${matchedSector.label})`,
    };
  }

  // 7. Return exact 105,600-entry Matrix Knowledge Match if domain/module matched
  if (scoredModules.length > 0 || bestSectorScore > 0) {
    const primaryMod = topModules[0];
    const secondaryMod = topModules[1];
    const reply =
      bestSectorScore > 0
        ? `Para ${matchedSector.label}, o módulo ${primaryMod.label} (${primaryMod.code}) funciona assim: ${primaryMod.summary}${
            secondaryMod
              ? ` Também integro ${secondaryMod.label} para completar sua operação.`
              : ''
          } Se quiser, diga "crie sistema de ${matchedSector.keys[0]}" que eu gero o link pronto agora mesmo.`
        : `Sobre ${primaryMod.label} (${primaryMod.domain}): ${primaryMod.summary}${
            secondaryMod
              ? ` Ele trabalha em conjunto com ${secondaryMod.label}.`
              : ''
          } Posso gerar um sistema interativo com esse recurso na aba Preview se você pedir.`;

    return {
      replyText: reply,
      workspaceArtifact: null,
      links: [],
      action: null,
      activeRouter: 'backup-kb-100k',
      matchedCategory: `${primaryMod.domain} • ${matchedSector.label}`,
    };
  }

  // 8. Check Curated keyword overlap fallback
  let bestCurated: { item: CuratedQa; score: number } | null = null;
  for (const item of CURATED_CORE_QA) {
    const score = scoreSimilarity(tokens, item.keywords);
    if (score >= 0.34 && (!bestCurated || score > bestCurated.score)) {
      bestCurated = { item, score };
    }
  }
  if (bestCurated) {
    return {
      replyText: bestCurated.item.answer.replace(/Jhon/g, robotName),
      workspaceArtifact: null,
      links: [],
      action: null,
      activeRouter: 'backup-kb-core',
      matchedCategory: bestCurated.item.category,
    };
  }

  // 9. Broad Multi-API Live Web Sweep before falling back to local contingency message
  const fallbackSweep = await runOpenWebApiSweep({
    queryText: rawQuery,
    userLocation: params.userLocation,
  });
  if (fallbackSweep) {
    recordLearnedQa({
      question: rawQuery,
      answer: fallbackSweep.replyText,
      links: fallbackSweep.links,
      category: fallbackSweep.category,
    });
    return {
      replyText: fallbackSweep.replyText,
      workspaceArtifact:
        explicitLinksPanelOrder && fallbackSweep.links.length > 0
          ? {
              title: `Varredura Multi-API • ${rawQuery.slice(0, 60)}`,
              mode: 'links',
              summary: fallbackSweep.replyText,
              links: fallbackSweep.links,
            }
          : null,
      links: fallbackSweep.links,
      action:
        explicitLinksPanelOrder && fallbackSweep.links.length > 0
          ? 'open_workspace'
          : null,
      activeRouter: `multi-api-sweep:${fallbackSweep.providersUsed.join('+')}`,
      matchedCategory: fallbackSweep.category,
    };
  }

  // 10. Helpful offline contingency response (clean, no Gemini pause/quota talk)
  return {
    replyText: `Estou pronto no nosso banco inteligente com ${TOTAL_MATRIX_QA_COUNT.toLocaleString('pt-BR')} pesquisas e ferramentas! Sobre "${rawQuery.slice(0, 80)}", posso criar agora mesmo sistemas PDV, folha de pagamento, controle de ponto, sites com link editável, abrir o GPS ao vivo, mostrar modelos ou abrir o estúdio de foto e vídeo — basta me dizer qual opção deseja usar.`,
    workspaceArtifact: null,
    links: [],
    action: null,
    activeRouter: 'backup-kb-contingency',
    matchedCategory: 'Operação Contínua',
  };
}

export function build100kBackupNdjsonBuffer(): Buffer {
  ensureCacheLoaded();
  const lines: string[] = [];

  lines.push(
    JSON.stringify({
      type: 'metadata',
      system: 'Jhon IA • Banco de Conhecimento & Backup Operacional',
      generatedAt: new Date().toISOString(),
      matrixEntriesCount: TOTAL_MATRIX_QA_COUNT,
      curatedCount: CURATED_CORE_QA.length,
      learnedCount: learnedEntries.length,
      customCount: customEntries.length,
    }),
  );

  for (const entry of customEntries) {
    lines.push(
      JSON.stringify({
        id: entry.id,
        source: 'custom-admin',
        category: entry.category,
        question: entry.question,
        answer: entry.answer,
      }),
    );
  }

  for (const entry of learnedEntries) {
    lines.push(
      JSON.stringify({
        id: entry.id,
        source: 'learned-gemini',
        category: entry.category,
        question: entry.question,
        answer: entry.answer,
      }),
    );
  }

  for (const item of CURATED_CORE_QA) {
    lines.push(
      JSON.stringify({
        id: item.id,
        source: 'curated-core',
        category: item.category,
        question: item.keywords.join(' '),
        answer: item.answer,
        action: item.action ?? null,
      }),
    );
  }

  // Materialize all 105,600 (25 sectors × 96 modules × 44 intents) compact Q&A records
  let seq = 1;
  for (const sector of SECTORS) {
    for (const mod of MODULES_CATALOG) {
      for (const intent of INTENT_ANGLES) {
        lines.push(
          JSON.stringify({
            id: `qa_${seq++}`,
            source: 'matrix-100k',
            sector: sector.label,
            domain: mod.domain,
            module: mod.label,
            code: mod.code,
            q: `${intent.prefix} ${mod.label} em ${sector.label}?`,
            a: `${intent.verb}: ${mod.summary} Aplicado para ${sector.label} com publicação editável na Dashboard Jhon.`,
          }),
        );
      }
    }
  }

  return Buffer.from(lines.join('\n'), 'utf8');
}
