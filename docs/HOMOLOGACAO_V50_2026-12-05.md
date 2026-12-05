# Homologação v5.0 — Festival de Ciência

Data: 05/12/2026.

## Escopo
Redesign frontend de App.tsx, GatewayPanel.tsx e styles.css: identidade esmeralda, home, filtros rápidos, navegação flutuante, jornada, demonstração, ranking, radar, indicadores responsivos e relatório de ranking dedicado à impressão A4.

## Evidências
- PR #9: https://github.com/rayssa-gm/webdev_11-11/pull/9 — integrado em eaeb855451e95fd46ac18bc9dc60569df45b1ca2.
- CI inicial: https://github.com/rayssa-gm/webdev_11-11/actions/runs/47531606324 — sucesso.
- CI final: https://github.com/rayssa-gm/webdev_11-11/actions/runs/47533320813 — sucesso.
- Inspeção QA: capturas mobile fornecidas pela responsável, incluindo prévias de impressão; após refinamento, responsável confirmou 7/7 testes complementares (PDF ranking e individual, alto contraste ranking e demo, notas e média, recibo simulado, recuperação de progresso).
- QA Worker restaurado: ALLOWED_ORIGIN=http://localhost:5173, VOTING_DISABLED=true; bindings secretos preservados.
- Deploy: https://github.com/rayssa-gm/webdev_11-11/actions/runs/47533813863 — typecheck, testes, catálogo, sintaxe backend, gateway produção, build e deploy aprovados.

## Preservação e limites
Nenhuma alteração de backend, planilha ou Worker de produção nesta versão. Nenhum voto oficial enviado pelo assistente. A demonstração permanece isolada. A aprovação visual complementar é declaração da responsável; não houve auditoria independente do PDF completo nem inspeção visual pós-deploy pelo assistente. Não se afirma aprovação individual dos 21 itens do checklist inicial sem confirmação explícita.

Site: https://rayssa-gm.github.io/webdev_11-11/
