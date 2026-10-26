# Comex Route Audit

Crie um SaaS para auditoria e cruzamento de documentos de comércio internacional focado no modal rodoviário, chamado 'ComexAI'. O design deve ser moderno, profissional e limpo, utilizando tons de azul marítimo e cinza escuro. A tela principal deve conter áreas de upload estilo drag-and-drop bem sinalizadas para cinco documentos: 1. 'Commercial Invoice' (PDF), 2. 'Packing List' (PDF), 3. 'CRT (Conhecimento Rodoviário)' (PDF), 4. 'Nota Fiscal' (PDF ou XML) e 5. 'DU-E (Declaração Única de Exportação)' (PDF ou XML). Adicione um botão destacado chamado 'Iniciar Conferência Rodoviária'. Quando clicado, exiba uma animação de carregamento (spinner) e depois mostre um painel de resultados contendo:

Cards de métricas rápidas: Status da Carga (Aprovado/Divergência), Incoterm, Divergência de Peso (KG), Validação de Valores (Moeda Estrangeira vs Reais da NF) e Vínculo DU-E x NF-e.

Uma seção de 'Dados do Transporte' extraídos do CRT (Placa do Veículo, Transportadora, Local de Origem/Destino).

Uma tabela de conciliação completa e comparativa de itens apontando NCM, descrição, quantidades, pesos e valores entre os 5 documentos, indicando divergências ou conformidade com badges coloridos.

Um campo estruturado com o 'Relatório Final de Riscos Aduaneiros'.

Inclua um aviso visual claro de que todos os arquivos enviados são destruídos da memória temporária imediatamente após o processamento para garantir total privacidade dos dados comerciais.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://comex-scan-ai.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/7a57a4ef-30ae-42ab-87ac-2a04cfda5350).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
