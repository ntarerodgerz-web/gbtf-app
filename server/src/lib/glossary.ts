const portuguese: Record<string, string> = {
  Home: "Início",
  Lar: "Início",
  Reports: "Relatórios",
  Resources: "Recursos",
  Profile: "Perfil",
  "Submit Report": "Enviar relatório",
  "Trainer's Details": "Dados do formador",
  "Trainer details": "Dados do formador",
  "Detalhes do treinador": "Dados do formador",
  Requests: "Pedidos",
  Solicitações: "Pedidos",
  "Doctrinal Stand": "Posição doutrinária",
  "Create a post": "Criar uma publicação",
  "Crie uma postagem": "Criar uma publicação",
  "GBTF Trainer info": "Dados do formador GBTF",
  "Informações do instrutor GBTF": "Dados do formador GBTF",
  "Trainers travel funds request form": "Formulário de pedido de fundos de viagem dos formadores",
  "Formulário de solicitação de fundos para viagens de instrutores": "Formulário de pedido de fundos de viagem dos formadores",
  "GBTF Calendar": "Calendário GBTF",
  "GBTF Reports": "Relatórios GBTF",
  "GBTF Phone Beneficiary Log Form": "Formulário de registo de beneficiário de telefone GBTF",
  "Formulário de registro de beneficiário de telefone GBTF": "Formulário de registo de beneficiário de telefone GBTF",
  "GBTF Statement of Faith": "Declaração de fé da GBTF",
  "Africa Website": "Site de África",
  "Site da África": "Site de África",
  "Associates Contract": "Contrato de associados",
  FAQ: "Perguntas frequentes",
  Contracts: "Contratos",
  "Taking Biblical Education to Nationals": "Levar a educação bíblica às nações",
  "Levando a educação bíblica aos nacionais": "Levar a educação bíblica às nações",
  Announcements: "Anúncios",
  "Daily posts": "Publicações diárias",
  "Latest news and updates": "Últimas notícias e atualizações",
  Photographs: "Fotografias",
  "Public messages": "Mensagens públicas",
  Videos: "Vídeos",
  Documents: "Documentos",
  "Public resources": "Recursos públicos",
  "Official website": "Site oficial",
  "Social media": "Redes sociais",
  Conversations: "Conversas",
  "Articles and education": "Artigos e formação",
  Livestreams: "Transmissões ao vivo",
  "Member services": "Serviços de membros",
  "Ministry Updates": "Atualizações do ministério",
  "Leadership and Training": "Liderança e formação",
  "Organisational Announcement": "Anúncio organizacional",
  "General Notice": "Aviso geral",
  "General Update": "Atualização geral",
  "Public Message": "Mensagem pública",
  "Advancing the Mission of Church Planting Across Nations": "Avançar a missão de plantação de igrejas em todas as nações",
};

export function glossaryTranslation(text: string, targetLang: string) {
  if (targetLang !== "pt") return null;
  return portuguese[text.trim()] ?? null;
}

export function polishTranslation(text: string, targetLang: string) {
  if (targetLang !== "pt") return text;
  return text
    .replaceAll("pelo GBTF", "pela GBTF")
    .replaceAll("Pelo GBTF", "Pela GBTF")
    .replaceAll("ao GBTF", "à GBTF")
    .replaceAll("Ao GBTF", "À GBTF")
    .replaceAll("do GBTF", "da GBTF")
    .replaceAll("Do GBTF", "Da GBTF")
    .replaceAll("no GBTF", "na GBTF")
    .replaceAll("No GBTF", "Na GBTF")
    .replaceAll("o GBTF", "a GBTF")
    .replaceAll("O GBTF", "A GBTF")
    .replaceAll("A GBTF está empenhado", "A GBTF está empenhada")
    .replaceAll("Organizaçãa GBTF", "Organização da GBTF")
    .replaceAll("permite aa GBTF", "permite à GBTF")
    .replaceAll("treinadores", "formadores")
    .replaceAll("Treinadores", "Formadores")
    .replaceAll("treinador", "formador")
    .replaceAll("Treinador", "Formador")
    .replaceAll("instrutores", "formadores")
    .replaceAll("Instrutores", "Formadores")
    .replaceAll("instrutor", "formador")
    .replaceAll("Instrutor", "Formador")
    .replaceAll("registro", "registo")
    .replaceAll("Registro", "Registo")
    .replaceAll("registros", "registos")
    .replaceAll("Registros", "Registos")
    .replaceAll("seção", "secção")
    .replaceAll("Seção", "Secção")
    .replaceAll("seções", "secções")
    .replaceAll("arquivo", "ficheiro")
    .replaceAll("tela", "ecrã")
    .replaceAll("atividades", "actividades")
    .replaceAll("Atividades", "Actividades")
    .replaceAll("atividade", "actividade")
    .replaceAll("Atividade", "Actividade");
}

export function providerLanguage(code: string) {
  return code === "pt" ? "pt-PT" : code;
}
