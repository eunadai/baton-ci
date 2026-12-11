// Portuguese words that are common in code and are not English words too. Words both languages share
// ("data", "total", "base", "pasta", "tempo", "anterior", "remover") stay out, so English code never fails;
// terms with no natural translation ("cpf", "pix", "boleto") stay out as well. Short on purpose: it misses
// rare words rather than guess. A project adds or allows words in its config.
const WORDS = new Set(
  [
    "abrir acesso adicionar alterar altura amanha apagar arquivo ativo atualizar aviso bairro botao",
    "buscar cabecalho cadastro calcular campo cancelado cancelar capitulo carregar carrinho cartao",
    "categoria cidade cliente cobranca cobrar coluna compra comprador comprar concluido configuracao",
    "confirmar consulta conta conteudo criar definir deletar desconto descricao doenca editar empresa",
    "endereco entrar entrega enviar erro esconder estado estoque etapa exame excluir exibir fatura",
    "fechado fechar filtro finalizar fonte formulario foto frete funcionario genero gerar grupo hoje hora",
    "idade imagem imposto inativo iniciar inicio largura leitura linha lista listar livro medico mensagem",
    "minuto mostrar nascimento nivel nome novo numero obter ontem ordenar paciente pagamento pagar pagina",
    "pago pedido pendente perfil pergunta permissao pesquisa pontuacao preco primeiro produto proximo",
    "quantidade receita remedio resposta resultado rodape sair saldo salvar saude segundo semana senha",
    "sintoma tabela tamanho tela telefone tentativa texto tipo titulo ultimo usuario validar valor venda",
    "vendedor vender verificar versiculo voltar",
  ].flatMap((row) => row.split(" ")),
)

export const normalize = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

// "cartaoPagamento", "CARTAO_PAGAMENTO" and "CartãoPagamento" all give "cartao" and "pagamento".
export const wordsOf = (identifier: string): ReadonlyArray<string> =>
  (identifier.normalize("NFD").replace(/\p{M}/gu, "").match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+/g) ?? []).map((word) => word.toLowerCase())

const singulars = (word: string): ReadonlyArray<string> => [word, word.replace(/s$/, ""), word.replace(/es$/, ""), word.replace(/oes$/, "ao"), word.replace(/ens$/, "em")]

export const portugueseWord = (identifier: string, extra: ReadonlySet<string>, allowed: ReadonlySet<string>): string | undefined =>
  wordsOf(identifier).find((word) => !allowed.has(word) && singulars(word).some((form) => !allowed.has(form) && (WORDS.has(form) || extra.has(form))))
