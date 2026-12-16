# Piloto Siqui — busca com rosto de perfil

## Ponto de partida

O serviço `siqui` em `southamerica-east1` serve o álbum pelo [endereço público](https://siqui-fotos.cloud.run/eventos/16-10-2026-siqui). A revisão avaliada foi `siqui-00002-fnz`. O worker de importação roda na máquina do operador. O [runbook](../apps/backend/README_DEPLOY.md) descreve ambos. Ao associar um novo endereço, vincule o hostname exato ao tenant Siqui.

## Resultado de referência

O participante forneceu uma selfie e identificou manualmente as 12 fotos em que aparece entre as 792 do evento. As cópias do WhatsApp foram associadas aos originais por comparação da imagem inteira. Com a selfie preparada como no navegador, a busca no índice publicado produziu os seguintes resultados para essa pessoa.

| Faixa de distância | Fotos do gabarito | Fotos fora do gabarito |
| --- | ---: | ---: |
| Principal, abaixo de 0,50 | 8 | 0 |
| Revisão, de 0,50 a 0,55 inclusive | 0 | 11 |
| Total aceito se o teto subisse até a quarta foto ausente (aprox. 0,57933) | 9 | 42 |

Três originais não tinham nenhum vetor no índice. O detector atual também retornou zero rostos nas três cópias fornecidas. A quarta foto tinha um vetor, a 0,57933 da selfie. Esse é o melhor resultado por arquivo e, em fotos com duas pessoas, a distância por si só não identifica qual rosto foi detectado.

No teste offline com a CNN do dlib a 750 px, surgiram detecções nas três fotos sem vetor. A menor distância à selfie em cada uma ficou entre 0,636 e 0,652. Esse teste usou as cópias do ZIP, que podem diferir dos originais após compressão e redimensionamento.

## Como continuar

1. Solicite ao responsável, por canal privado, a selfie, o gabarito e os nomes dos arquivos correspondentes. Conserve imagens, identificadores individuais e vetores fora do Git. O [guia de avaliação](../apps/backend/app/evaluation/README.md#event-search) descreve o manifesto e os adaptadores locais.
2. Reproduza a linha de base com as mesmas 792 fotos, a mesma selfie e as regras de limite acima. Distinga o índice servido de uma nova indexação offline. Registre erros de leitura e fotos sem detecção.
3. Nas quatro ausências, confira visualmente se a caixa cobre o rosto do participante. Compare primeiro os detectores e depois a distância produzida pelo modelo de reconhecimento. Inclua as outras 780 fotos ao contar falsos positivos.
4. Compare o candidato com os 8 acertos e 0 falsos positivos da lista principal, registrando separadamente o que foi recuperado em revisão. Valide também com outras pessoas e selfies externas ao álbum antes de decidir sobre reindexação ou mudança em produção.
