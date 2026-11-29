# Agenda Cultural

Agregador de agendas culturais por cidade: coleta eventos publicados por perfis de agenda cultural (inicialmente no Instagram) ou enviados por produtores, passa cada um por revisão humana e publica para o público, com push notifications.

## Origem dos dados

**Cidade**:
Recorte geográfico onde a plataforma opera; cada **Evento** e cada **Perfil-fonte** pertence a exatamente uma **Cidade**. A primeira é Natal/RN.
_Avoid_: Região, praça, local

**Perfil-fonte**:
Perfil externo (hoje, no Instagram) que divulga eventos culturais de uma **Cidade** e do qual a plataforma coleta **Posts coletados**.
_Avoid_: Fonte, conta, página, perfil de agenda

**Post coletado**:
Publicação bruta de um **Perfil-fonte**, guardada como veio; pode dar origem a zero, um ou vários **Rascunhos**.
_Avoid_: Entrada, item, publicação

**Produtor cultural**:
Pessoa ou organização que realiza eventos e, numa segunda fase, envia **Rascunhos** diretamente pela plataforma.
_Avoid_: Organizador, promotor, artista

## Revisão

**Rascunho**:
Candidato a **Evento**, extraído de um **Post coletado** ou enviado por um **Produtor cultural**, aguardando **Revisão**.
_Avoid_: Entrada, sugestão, pendente

**Revisão**:
Etapa humana obrigatória em que um **Curador** corrige um **Rascunho** e o aprova (virando ou se juntando a um **Evento**) ou o rejeita.
_Avoid_: Moderação, curadoria, aprovação

**Curador**:
Pessoa autorizada a fazer **Revisão** nas **Cidades** às quais está vinculada.
_Avoid_: Moderador, revisor, admin

## Público

**Evento**:
Acontecimento cultural com data, horário e local, exibido ao público depois de aprovado na **Revisão**; pode reunir vários **Rascunhos** duplicados.
_Avoid_: Entrada, post, item, agenda

**Evento salvo**:
**Evento** que uma pessoa do público marcou no seu dispositivo para receber **Lembrete**.
_Avoid_: Favorito, interesse

**Lembrete**:
Push notification sobre um **Evento salvo**, enviada perto do seu início.
_Avoid_: Alerta, aviso

**Resumo semanal**:
Push notification periódica com os **Eventos** da semana numa **Cidade**, filtrados pelas categorias que a pessoa segue.
_Avoid_: Digest, newsletter
