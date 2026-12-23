/**
 * Tabela que vira uma lista de cartões abaixo de 1024 px, só com CSS: cada linha passa a ser uma
 * grade de duas colunas (nome | valor em cima, detalhes embaixo) e a ordem vem de `max-lg:order-N`
 * em cada célula. O HTML é um só, então não há campo repetido para o teclado nem o leitor de tela.
 *
 * Mudar o `display` tira o papel de tabela em alguns navegadores: por isso as tabelas que usam
 * estas classes repetem `role="table"`, `role="row"` e `role="cell"`.
 */
export const responsiveTable = {
  table: 'w-full text-left text-sm max-lg:block',
  head: 'text-muted-foreground max-lg:sr-only',
  body: 'max-lg:block',
  row: 'border-b border-border last:border-0 max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:gap-x-3 max-lg:gap-y-1.5 max-lg:p-4',
  cell: 'min-w-0 break-words lg:px-4 lg:py-3',
}
