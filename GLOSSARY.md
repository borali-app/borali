# Borali

Agregador de agendas culturais por cidade: coleta eventos publicados por perfis de agenda cultural (inicialmente no Instagram) ou enviados por produtores, passa cada um por revisão humana e publica para o público, com push notifications.

Entre parênteses, o nome do termo no código, que é em inglês. No banco, o mesmo nome em `snake_case` (`source_profile`).

## Origem dos dados

**Cidade** (`City`):
Recorte geográfico onde a plataforma opera, podendo abranger a região metropolitana de um município; cada **Evento** e cada **Perfil-fonte** pertence a exatamente uma **Cidade**. A primeira é Natal/RN (incluindo Parnamirim, São Gonçalo do Amarante, Macaíba e Extremoz).
_Avoid_: Região, praça, local

**Perfil-fonte** (`SourceProfile`):
Perfil externo (hoje, no Instagram) que divulga eventos culturais de uma **Cidade**, autorizou a coleta e do qual a plataforma coleta **Posts coletados**; é sempre creditado nos **Eventos** que originou.
_Avoid_: Fonte, conta, página, perfil de agenda

**Post coletado** (`CollectedPost`):
Publicação de um **Perfil-fonte**, identificada pelo seu ID no Instagram e coletada uma única vez; pode dar origem a zero, um ou vários **Rascunhos**.
_Avoid_: Entrada, item, publicação

**Produtor cultural** (`Producer`):
Pessoa ou organização que realiza eventos, com página própria que reúne seus **Eventos**; quem cuida dela tem uma **Conta de Produtor**.
_Avoid_: Organizador, promotor, artista

**Conta de Produtor** (`ProducerAccount`):
E-mail convidado por um **Curador** para cuidar da página de um **Produtor cultural**: entra e edita os dados da página, sem acesso à Curadoria. Uma página pode ter várias, e uma pessoa pode cuidar de várias páginas.
_Avoid_: Usuário, login, perfil

**Lembrete mensal** (`MonthlyReminder`):
E-mail que convida, uma vez por mês, cada pessoa com **Conta de Produtor** a enviar a programação. Desliga por um link, sem login. Não confundir com **Lembrete**, que é do público.
_Avoid_: Newsletter, convite

**Pedido de página** (`PageRequest`):
Pedido público de alguém para cuidar da página de um **Produtor cultural**, existente ou nova. Um **Curador** da **Cidade** aprova, o que cria a **Conta de Produtor** e apaga o pedido, ou recusa.
_Avoid_: Cadastro, inscrição, solicitação

## Revisão

**Produtor verificado** (`VerifiedProducer`):
**Produtor cultural** que um **Curador** da **Cidade** marcou como de confiança: os **Eventos** que ele envia são publicados sem **Revisão** (ADR 0004).
_Avoid_: Produtor aprovado, produtor oficial, parceiro

**Rascunho** (`Draft`):
Candidato a **Evento**, com uma **Origem do Rascunho**, aguardando **Revisão**.
_Avoid_: Entrada, sugestão, pendente

**Origem do Rascunho** (`DraftOrigin`):
De onde veio um **Rascunho**: **Post coletado** ou **Envio de Produtor**; determina quem recebe o crédito no **Evento**.
_Avoid_: Fonte, canal, procedência

**Envio de Produtor** (`Submission`):
**Evento** que uma **Conta de Produtor** manda, com aceite dos termos de uso; vira um **Rascunho** e termina no ar ou recusado, com o motivo. O de um **Produtor verificado** vai direto ao ar.
_Avoid_: Solicitação, cadastro, inscrição

**Pedido de mudança** (`EventChangeRequest`):
**Envio de Produtor** que muda um **Evento** já publicado ligado à página dele; na **Revisão**, é uma **Atualização** com os campos pedidos já marcados. O de um **Produtor verificado** vale na hora.
_Avoid_: Edição, correção

**Revisão** (`Review`):
Etapa humana em que um **Curador** corrige um **Rascunho** e o aprova (como novo **Evento**, duplicata de um **Evento** existente ou **Atualização**) ou o rejeita. Obrigatória para todo **Rascunho**, menos os de **Produtor verificado**.
_Avoid_: Moderação, curadoria, aprovação

**Atualização** (`Update`):
**Rascunho** aprovado como mudança de um **Evento** já publicado (ex.: novo horário, **Status do Evento** Cancelado), em vez de criar um novo.
_Avoid_: Edição, correção, errata

**Curador** (`Curator`):
Pessoa autorizada a fazer **Revisão** e a gerenciar os **Perfis-fonte** nas **Cidades** às quais está vinculada.
_Avoid_: Moderador, revisor, admin

**Admin** (`Admin`):
Pessoa que gerencia a plataforma como um todo: **Cidades** e suas **Regiões**, **Categorias**, **Formatos** e **Curadores**.
_Avoid_: Superusuário, gestor, dono

## Público

**Evento** (`Event`):
Acontecimento cultural com data, horário e local, exibido ao público depois de aprovado na **Revisão**; pode reunir vários **Rascunhos** duplicados.
_Avoid_: Entrada, post, item, agenda

**Sessão** (`Session`):
Ocorrência de um **Evento** num momento e lugar específicos (início, fim opcional e **Local** ou local em texto livre); todo **Evento** tem uma ou mais. Quando só se sabe o dia, começa às 00:00, aparece com "horário não informado" (`allDay`) e só passa quando o último dia termina.
_Avoid_: Data, horário, ocorrência, apresentação

**Recorrência** (`Recurrence`):
Regra de repetição de um **Evento** (semanal, quinzenal ou mensal, com fim opcional) que gera suas **Sessões** automaticamente; é como se representa uma programação fixa de um **Local**. Pausada ou encerrada, tira as próximas **Sessões** e mantém as passadas.
_Avoid_: Repetição, série, programação fixa

**Região** (`Region`):
Subdivisão de uma **Cidade** usada para filtrar **Eventos**, derivada do **Local** (em Natal: Zonas Norte, Sul, Leste e Oeste e cada município da região metropolitana).
_Avoid_: Zona, bairro, área

**Local** (`Venue`):
Lugar confirmado por busca em mapa (nome, endereço, município, coordenadas), pertencente a uma **Cidade** e reaproveitado entre **Sessões**. Quando não é encontrado, a **Sessão** guarda o local em texto livre até um **Curador** convertê-lo em **Local**.
_Avoid_: Venue, espaço, endereço

**Status do Evento** (`EventStatus`):
Situação atual de um **Evento**: Confirmado, Adiado ou Cancelado.
_Avoid_: Estado, situação

**Evento encerrado** (`PastEvent`):
**Evento** cuja última **Sessão** já passou; sai da agenda e passa a ser listado só no arquivo do **Curador** e na página do **Produtor cultural**. O link da página continua abrindo; as imagens são apagadas 7 dias depois da última **Sessão**, exceto as de **Evento** Adiado, que espera nova data.
_Avoid_: Evento passado, arquivado, expirado

**Retirado do ar** (`Unpublished`):
**Evento** que um **Curador** tirou da agenda e da página pública; o registro continua no painel e pode voltar ao ar. É moderação, não informação ao público: um evento que não vai acontecer tem **Status do Evento** Cancelado.
_Avoid_: Excluído, oculto, despublicado

**Mudança de Evento** (`EventChange`):
Registro de que o **Status do Evento** ou as **Sessões** de um **Evento** publicado mudaram, com o antes e o depois; é o que dispara o aviso a quem salvou o **Evento**.
_Avoid_: Histórico, log, notificação

**Categoria** (`Category`):
Linguagem ou tema cultural de um **Evento** (ex.: Música, Teatro, Cultura Black), de uma lista única para todas as **Cidades**, mantida pelo **Admin**; um **Evento** pode ter várias.
_Avoid_: Tag, gênero, tipo, linguagem

**Formato** (`Format`):
Tipo de acontecimento de um **Evento** (ex.: Show, Festival, Feira, Sarau, Oficina); cada **Evento** tem exatamente um.
_Avoid_: Tipo de evento, modalidade, categoria

**Programação** (`Lineup`):
Atrações de um **Evento**, na ordem em que se apresentam, cada uma com horário opcional.
_Avoid_: Line-up, grade, agenda

**Couvert artístico** (`CoverCharge`):
Valor cobrado pelo **Local** à parte do ingresso; não torna o **Evento** pago.
_Avoid_: Taxa, consumação, entrada

**Acessibilidade do Local** (`VenueAccessibility`):
Recursos físicos permanentes de um **Local** (ex.: rampa, elevador, banheiro acessível), cadastrados uma vez e herdados por todas as suas **Sessões**.
_Avoid_: Acessibilidade física, infraestrutura

**Acessibilidade do Evento** (`EventAccessibility`):
Recursos oferecidos por um **Evento** específico (ex.: Libras, audiodescrição, legendas, sessão relaxada), exibidos junto com a **Acessibilidade do Local**.
_Avoid_: Recursos de acessibilidade, inclusão

**Evento salvo** (`SavedEvent`):
**Evento** que uma pessoa do público marcou no seu dispositivo para receber **Lembrete**.
_Avoid_: Favorito, interesse

**Categoria seguida** (`FollowedCategory`):
**Categoria** que uma pessoa do público escolheu no seu dispositivo para receber o **Resumo semanal**.
_Avoid_: Interesse, assinatura

**Inscrição de push** (`PushSubscription`):
Autorização de um dispositivo para receber push notifications, com a **Cidade** e uma cópia dos seus **Eventos salvos** e **Categorias seguidas**.
_Avoid_: Assinante, usuário

**Lembrete** (`Reminder`):
Push notification sobre um **Evento salvo**, enviada na manhã do dia da sua próxima **Sessão**.
_Avoid_: Alerta, aviso

**Aviso de mudança** (`ChangeNotice`):
Push notification enviada a quem salvou um **Evento** quando ele é cancelado, adiado ou confirmado de novo, ou quando uma próxima **Sessão** muda; vem de uma ou mais **Mudanças de Evento**.
_Avoid_: Alerta, atualização

**Resumo semanal** (`WeeklyDigest`):
Push notification enviada às quintas com os **Eventos** do fim de semana numa **Cidade**, filtrados pelas **Categorias** que a pessoa segue.
_Avoid_: Digest, newsletter
