/**
 * Modelo de documento imprimível do aluno.
 *
 * Os construtores em `buildDocuments.ts` produzem este modelo puro
 * (sem JSX), que a tela de impressão renderiza com CSS de
 * impressão limpo — o usuário imprime ou salva em PDF pelo
 * navegador. Lacunas de dados ausentes são marcadas com
 * `GAP` (sublinhado na renderização) para preenchimento manual.
 */

export const GAP = "____________________";

export type DocumentId =
  | "contrato"
  | "matricula"
  | "anamnese"
  | "permissao-saida"
  | "renovacao"
  | "notificacao-inadimplencia"
  | "rescisao"
  | "recibo";

export interface DocumentField {
  label: string;
  value: string;
}

export interface DocumentTable {
  headers: string[];
  rows: string[][];
  /** Linha de total exibida ao final da tabela. */
  total?: { label: string; value: string };
  /** Índice da linha a destacar (ex.: faixa contratada na tabela de preços). */
  highlightRowIndex?: number;
}

export interface DocumentSection {
  heading?: string;
  paragraphs?: string[];
  fields?: DocumentField[];
  table?: DocumentTable;
  /** Itens de lista (ex.: obrigações, autorizações). */
  items?: string[];
}

export interface SignatureBlock {
  name: string;
  role: string;
}

export interface DocumentModel {
  id: DocumentId;
  title: string;
  subtitle?: string;
  /** Identificação do aluno no cabeçalho do documento. */
  studentName: string;
  sections: DocumentSection[];
  /** "Cidade, 13 de dezembro de 2026." */
  placeAndDate: string;
  signatures: SignatureBlock[];
  /** Observação de rodapé (ex.: vias, validade). */
  footerNote?: string;
}

export interface DocumentCatalogEntry {
  id: DocumentId;
  title: string;
  description: string;
}

export const DOCUMENT_CATALOG: DocumentCatalogEntry[] = [
  {
    id: "contrato",
    title: "Contrato de prestação de serviços",
    description:
      "Contrato de reforço escolar com período, mensalidade, multa e rescisão.",
  },
  {
    id: "matricula",
    title: "Ficha de matrícula",
    description:
      "Dados do aluno, responsável, turma, contrato e autorizações.",
  },
  {
    id: "anamnese",
    title: "Ficha de anamnese",
    description:
      "Perfil de saúde e dificuldades registrados no cadastro (LGPD).",
  },
  {
    id: "permissao-saida",
    title: "Permissão de saída do aluno",
    description:
      "Autorização do responsável com as pessoas que podem retirar o aluno.",
  },
  {
    id: "renovacao",
    title: "Renovação contratual",
    description: "Termo de renovação do contrato por novo período.",
  },
  {
    id: "notificacao-inadimplencia",
    title: "Notificação de inadimplência",
    description:
      "Aviso formal das mensalidades em aberto, com valores atualizados.",
  },
  {
    id: "rescisao",
    title: "Termo de rescisão",
    description: "Encerramento do contrato, com valores pendentes se houver.",
  },
  {
    id: "recibo",
    title: "Recibos de pagamento",
    description: "Um recibo por mensalidade paga, com valor por extenso.",
  },
];

/** Preenche um dado ou devolve a lacuna sublinhada. */
export function fill(value: string | null | undefined): string {
  const text = value?.trim();
  return text ? text : GAP;
}

/** Local e data por extenso para o fechamento do documento. */
export function placeAndDate(city: string | null | undefined, dateLabel: string): string {
  return `${fill(city)}, ${dateLabel}.`;
}
