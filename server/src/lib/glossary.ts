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

// Short labels that machine translation often gets wrong without context.
const glossaries: Record<string, Record<string, string>> = {
  pt: { ...portuguese, "Review history": "Histórico de revisão", "Switch role": "Mudar de função", "Mark as under review": "Marcar como em análise", "Saved": "Salvos", "Baptized": "Batizados", "Compile reports": "Compilar relatórios", "Group by": "Agrupar por", "Top Country": "País em destaque", "Churches Reporting": "Igrejas que reportaram", "Church planters": "Plantadores de igrejas", "Trainers": "Formadores", "All submitted": "Todos os enviados", "Approved only": "Apenas aprovados", "Approved reports only": "Apenas relatórios aprovados", "Whole area": "Toda a área", "Reports from": "Relatórios de", "Trainers Reporting": "Formadores que reportaram", "Coordinators Reporting": "Coordenadores que reportaram", "Directors Reporting": "Diretores que reportaram", "Top Reporter": "Principal responsável", "Filters": "Filtros", "GBTF Compiled Report": "Relatório compilado GBTF" },
  fr: { Home: "Accueil", "Review history": "Historique des examens", "Switch role": "Changer de rôle", "Your review": "Votre examen", "Mark as under review": "Marquer comme en cours d'examen", "Saved": "Sauvés", "Baptized": "Baptisés", "Compile reports": "Compiler les rapports", "Group by": "Regrouper par", "Top Country": "Premier pays", "Churches Reporting": "Églises ayant fait rapport", "Church planters": "Planteurs d'églises", "Trainers": "Formateurs", "All submitted": "Tous les rapports soumis", "Approved only": "Approuvés uniquement", "Approved reports only": "Rapports approuvés uniquement", "Whole area": "Toute la zone", "Reports from": "Rapports de", "Trainers Reporting": "Formateurs ayant fait rapport", "Coordinators Reporting": "Coordinateurs ayant fait rapport", "Directors Reporting": "Directeurs ayant fait rapport", "Top Reporter": "Premier rapporteur", "Filters": "Filtres", "GBTF Compiled Report": "Rapport compilé GBTF" },
  sw: { Home: "Nyumbani", "Review history": "Historia ya mapitio", "Switch role": "Badilisha jukumu", "Saved": "Waliookoka", "Baptized": "Waliobatizwa", "Compile reports": "Jumlisha ripoti", "Group by": "Panga kwa", "Top Country": "Nchi inayoongoza", "Churches Reporting": "Makanisa yaliyoripoti", "Church planters": "Waanzishaji wa makanisa", "Trainers": "Wakufunzi", "All submitted": "Zote zilizowasilishwa", "Approved only": "Zilizoidhinishwa tu", "Approved reports only": "Ripoti zilizoidhinishwa tu", "Whole area": "Eneo lote", "Reports from": "Ripoti kutoka kwa", "Trainers Reporting": "Wakufunzi walioripoti", "Coordinators Reporting": "Waratibu walioripoti", "Directors Reporting": "Wakurugenzi walioripoti", "Top Reporter": "Mripoti anayeongoza", "Filters": "Vichujio", "GBTF Compiled Report": "Ripoti jumuishi ya GBTF" },
  ar: { Home: "الرئيسية", "Review history": "سجل المراجعة", "Switch role": "تبديل الدور", "Saved": "المخلَّصون", "Baptized": "المعمَّدون", "Compile reports": "تجميع التقارير", "Group by": "التجميع حسب", "Top Country": "الدولة الأولى", "Churches Reporting": "الكنائس التي قدمت تقارير", "Church planters": "غارسو الكنائس", "Trainers": "المدربون", "All submitted": "جميع التقارير المرسلة", "Approved only": "المعتمدة فقط", "Approved reports only": "التقارير المعتمدة فقط", "Whole area": "المنطقة بأكملها", "Reports from": "التقارير من", "Trainers Reporting": "المدربون الذين قدموا تقارير", "Coordinators Reporting": "المنسقون الذين قدموا تقارير", "Directors Reporting": "المديرون الذين قدموا تقارير", "Top Reporter": "الأول بين مقدمي التقارير", "Filters": "عوامل التصفية", "GBTF Compiled Report": "تقرير GBTF المجمّع" },
  es: { Home: "Inicio", "Review history": "Historial de revisión", "Returned for changes": "Devuelto para correcciones", "Saved": "Salvos", "Baptized": "Bautizados", "Compile reports": "Compilar informes", "Group by": "Agrupar por", "Top Country": "País principal", "Churches Reporting": "Iglesias que informaron", "Church planters": "Plantadores de iglesias", "Trainers": "Capacitadores", "All submitted": "Todos los enviados", "Approved only": "Solo aprobados", "Approved reports only": "Solo informes aprobados", "Whole area": "Toda el área", "Reports from": "Informes de", "Trainers Reporting": "Capacitadores que informaron", "Coordinators Reporting": "Coordinadores que informaron", "Directors Reporting": "Directores que informaron", "Top Reporter": "Principal informante", "Filters": "Filtros", "GBTF Compiled Report": "Informe compilado de GBTF" },
  de: { Home: "Startseite" },
  it: { Home: "Home" },
};

export function glossaryEntries(targetLang: string): Record<string, string> {
  return Object.hasOwn(glossaries, targetLang) ? glossaries[targetLang] : {};
}

export function glossaryTranslation(text: string, targetLang: string) {
  const entries = glossaryEntries(targetLang);
  const key = text.trim();
  return Object.hasOwn(entries, key) ? entries[key] : null;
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
