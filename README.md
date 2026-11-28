zorzi-finance/
├── backend/
│ ├── app/
│ │ ├── main.py
│ │ ├── models/ # Conta, Transacao, Categoria, Meta, Investimento...
│ │ ├── importers/ # nubank_cartao.py, inter_conta.py, inter_cartao.py
│ │ ├── services/ # categorizacao, metas, parcelas, cdi
│ │ └── routers/ # /importar, /transacoes, /metas, /investimentos
│ └── tests/fixtures/ # CSVs de exemplo anonimizados
├── frontend/src/
│ ├── pages/ # Dashboard, Transacoes, Metas, Investimentos, Importar
│ └── components/
└── docker-compose.yml # para quando for publicar

## Agradecimentos

A arquitetura deste projeto se inspira no [Securo](https://github.com/securo-finance/securo), um app open source de finanças pessoais. Nenhum código dele foi copiado; o dashboard usa o componente Analytics Bento de [vasnev.art](https://vasnev.art) (via 21st.dev). As ideias aproveitadas estão listadas em [docs/REFERENCIAS.md](docs/REFERENCIAS.md).
