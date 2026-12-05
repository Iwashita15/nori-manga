# Nori Mangás

Monorepo com cliente Angular standalone em web/ e função Node em api/.
Use Node 24, npm install e npx vercel dev na raiz. Para compilar, npm run build.
Para testar o contrato da função com respostas simuladas, node --test.

O catálogo gratuito sem anúncios usa a [API MangaDex](https://api.mangadex.org/docs/).
Exibe conteúdo classificado safe e filtra capítulos pt-br. Atualizados considera a atividade global do título. As capas passam pela função Node com cache de um dia. As páginas são carregadas diretamente da origem. A disponibilidade depende de idioma, região e provedor. O Blob é privado. A API oferece uma estante pública compartilhada sem login. Qualquer visitante pode consultar e alterar favoritos e progresso. A leitura exige internet.

Importe o repositório na Vercel usando a raiz e o preset Other. vercel.json define o build e a saída. Conecte um Blob privado com BLOB_READ_WRITE_TOKEN.
