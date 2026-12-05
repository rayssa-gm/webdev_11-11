# Implantação v4

## QA primeiro
- Usar exclusivamente planilha e Apps Script QA, com dados sintéticos.
- Fechar avaliações no QA; atualizar Code.gs; executar configureJourney_ pelo editor; configurar AVALIA_ADMIN_SECRET independente com pelo menos 32 caracteres; preservar segredo do gateway.
- Implantar nova versão QA; atualizar Worker QA com src/index.js da branch; abrir QA temporariamente para testes sintéticos.
- Validar jornada persistente, quota, substituição pendente, bloqueio de projeto externo, recibo, radar, QR por câmera, contraste, CSV e relatório em desktop e celular.
- Fechar QA após testes. Registrar evidências e resultados.

## Produção somente após aprovação
- Backup privado da planilha e versões anteriores do Worker e Apps Script. Fechar avaliações no servidor e gateway durante migração.
- Executar configureJourney_ sem apagar linhas. Configurar segredo administrativo exclusivo. Implantar backend e gateway compatíveis antes de publicar frontend; manter janela de manutenção até verificar compatibilidade.
- Validar consultas sem gravação; publicar frontend após aprovação; restaurar estado autorizado. Nunca enviar avaliações fictícias em produção.
- Rollback: fechar avaliações, restaurar versões anteriores de frontend, Worker e Apps Script; preservar linhas e aba Atribuicoes.

## Outros eventos
VITE_EVENT_LABEL e VITE_EVENT_HEADING personalizam a identidade. Datas e contagens derivam do catálogo. Alterar catálogo frontend e PROJECTS backend em conjunto, validar modalidades, IDs, testes e regras de ranking. Usar planilha e implantação separadas para cada evento. Não reutilizar códigos ou avaliações de outro evento. A versão atual não é uma plataforma multi-evento dinâmica.
