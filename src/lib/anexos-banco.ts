import "server-only";
import type { Anexo, CategoriaAnexo } from "./anexos";

export const COLUNAS_ANEXO = "id, nome, categoria, tipo, tamanho, criado_em, usuario_id, transacao_id";

export type LinhaAnexo = {
  id: string;
  nome: string;
  categoria: CategoriaAnexo;
  tipo: string;
  tamanho: number | string;
  criado_em: string;
  usuario_id: string | null;
  transacao_id: string | null;
};

export const paraAnexo = (l: LinhaAnexo): Anexo => ({
  id: l.id,
  nome: l.nome,
  categoria: l.categoria,
  tipo: l.tipo,
  tamanho: Number(l.tamanho),
  criadoEm: l.criado_em,
  usuarioId: l.usuario_id,
  transacaoId: l.transacao_id,
});
