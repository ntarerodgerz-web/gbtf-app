type Copy = { title: string; body: string };

const copy: Record<string, Record<string, Copy>> = {
  en: {
    "report.submitted": { title: "Report received", body: "Your GBTF report was received and stored in the GBTF database." },
    "report.under_review": { title: "Report under review", body: "Your report is now under review." },
    "report.approved": { title: "Report approved", body: "Your report has been approved." },
    "report.approvedMany": { title: "Reports approved", body: "{count} of your reports have been approved." },
    "report.rejected": { title: "Report rejected", body: "Your report was not approved. Open the GBTF App for details." },
    "report.returned": { title: "Report returned for changes", body: "A reviewer returned your report for changes. Open the GBTF App to read the notes." },
    "report.waiting": { title: "New report to review", body: "A new GBTF report is waiting for your review." },
    "travel.submitted": { title: "Travel request received", body: "Your travel fund request was received and stored in the GBTF database." },
    "travel.under_review": { title: "Travel request under review", body: "Your travel fund request is now under review." },
    "travel.approved": { title: "Travel request approved", body: "Your travel fund request has been approved." },
    "travel.rejected": { title: "Travel request rejected", body: "Your travel fund request was not approved. Open the GBTF App for details." },
    "contract.pending": {
      title: "Associate Agreement waiting for your signature",
      body: "{name} signed the GBTF Associate Agreement. Open the pending contract and add the authorized representative details, signature, and date.",
    },
    "contract.signed": {
      title: "Associate Agreement signed",
      body: "Your signature is saved. The authorized GBTF representative has been notified and must sign before this agreement is complete.",
    },
    "contract.complete": {
      title: "Associate Agreement complete",
      body: "{name} signed as the authorized GBTF representative. Your Associate Agreement is now complete.",
    },
    "faith.accepted": { title: "Statement of Faith received", body: "Your Statement of Faith acceptance is stored in the GBTF database." },
    "post.submitted": { title: "Public post waiting for approval", body: "{title} was submitted and is waiting for Super Admin approval." },
    "post.approved": { title: "Public post approved", body: "{title} was approved and is now visible on the GBTF home page." },
    "post.rejected": { title: "Public post not approved", body: "{title} was not approved. Open the GBTF App for details." },
    "payment.review": { title: "GBTF payment waiting for your review", body: "Payment {reference} of {amount} USD is waiting for your review. Open Review, then sign the receipt." },
    "payment.received": { title: "GBTF payment receipt signed", body: "{name} signed the receipt for payment {reference}." },
    "payment.admin": { title: "GBTF payment receipt stored", body: "The signed receipt for payment {reference} is stored on the Super Admin dashboard." },
  },
  fr: {
    "report.submitted": { title: "Rapport reçu", body: "Votre rapport GBTF a été reçu et enregistré dans la base de données GBTF." },
    "report.under_review": { title: "Rapport en cours d'examen", body: "Votre rapport est maintenant en cours d'examen." },
    "report.approved": { title: "Rapport approuvé", body: "Votre rapport a été approuvé." },
    "report.approvedMany": { title: "Rapports approuvés", body: "{count} de vos rapports ont été approuvés." },
    "report.rejected": { title: "Rapport rejeté", body: "Votre rapport n'a pas été approuvé. Ouvrez l'application GBTF pour les détails." },
    "report.returned": { title: "Rapport renvoyé pour correction", body: "Un réviseur a renvoyé votre rapport pour correction. Ouvrez l'application GBTF pour lire les remarques." },
    "report.waiting": { title: "Nouveau rapport à examiner", body: "Un nouveau rapport GBTF attend votre examen." },
    "travel.submitted": { title: "Demande de voyage reçue", body: "Votre demande de fonds de voyage a été reçue et enregistrée dans la base de données GBTF." },
    "travel.under_review": { title: "Demande de voyage en cours d'examen", body: "Votre demande de fonds de voyage est maintenant en cours d'examen." },
    "travel.approved": { title: "Demande de voyage approuvée", body: "Votre demande de fonds de voyage a été approuvée." },
    "travel.rejected": { title: "Demande de voyage rejetée", body: "Votre demande de fonds de voyage n'a pas été approuvée. Ouvrez l'application GBTF pour les détails." },
    "contract.pending": {
      title: "Accord d'associé en attente de votre signature",
      body: "{name} a signé l'accord d'associé GBTF. Ouvrez le contrat en attente et ajoutez les informations, la signature et la date du représentant autorisé.",
    },
    "contract.signed": {
      title: "Accord d'associé signé",
      body: "Votre signature est enregistrée. Le représentant GBTF autorisé a été informé et doit signer avant que cet accord soit complet.",
    },
    "contract.complete": {
      title: "Accord d'associé terminé",
      body: "{name} a signé en tant que représentant GBTF autorisé. Votre accord d'associé est maintenant complet.",
    },
    "faith.accepted": { title: "Déclaration de foi reçue", body: "Votre acceptation de la déclaration de foi est enregistrée dans la base de données GBTF." },
    "post.submitted": { title: "Publication publique en attente d'approbation", body: "{title} a été soumise et attend l'approbation du Super Admin." },
    "post.approved": { title: "Publication publique approuvée", body: "{title} a été approuvée et est maintenant visible sur la page d'accueil GBTF." },
    "post.rejected": { title: "Publication publique non approuvée", body: "{title} n'a pas été approuvée. Ouvrez l'application GBTF pour les détails." },
    "payment.review": { title: "Paiement GBTF en attente de votre examen", body: "Le paiement {reference} de {amount} USD attend votre examen. Ouvrez Examiner, puis signez le reçu." },
    "payment.received": { title: "Reçu de paiement GBTF signé", body: "{name} a signé le reçu du paiement {reference}." },
    "payment.admin": { title: "Reçu de paiement GBTF enregistré", body: "Le reçu signé du paiement {reference} est enregistré dans le tableau de bord Super Admin." },
  },
  sw: {
    "report.submitted": { title: "Ripoti imepokelewa", body: "Ripoti yako ya GBTF imepokelewa na kuhifadhiwa kwenye hifadhidata ya GBTF." },
    "report.under_review": { title: "Ripoti inakaguliwa", body: "Ripoti yako sasa inakaguliwa." },
    "report.approved": { title: "Ripoti imeidhinishwa", body: "Ripoti yako imeidhinishwa." },
    "report.approvedMany": { title: "Ripoti zimeidhinishwa", body: "Ripoti zako {count} zimeidhinishwa." },
    "report.rejected": { title: "Ripoti imekataliwa", body: "Ripoti yako haikuidhinishwa. Fungua programu ya GBTF kwa maelezo." },
    "report.returned": { title: "Ripoti imerudishwa kwa marekebisho", body: "Mkaguzi amerudisha ripoti yako kwa marekebisho. Fungua programu ya GBTF kusoma maoni." },
    "report.waiting": { title: "Ripoti mpya ya kukagua", body: "Ripoti mpya ya GBTF inasubiri ukaguzi wako." },
    "travel.submitted": { title: "Ombi la safari limepokelewa", body: "Ombi lako la fedha za safari limepokelewa na kuhifadhiwa kwenye hifadhidata ya GBTF." },
    "travel.under_review": { title: "Ombi la safari linakaguliwa", body: "Ombi lako la fedha za safari sasa linakaguliwa." },
    "travel.approved": { title: "Ombi la safari limeidhinishwa", body: "Ombi lako la fedha za safari limeidhinishwa." },
    "travel.rejected": { title: "Ombi la safari limekataliwa", body: "Ombi lako la fedha za safari halikuidhinishwa. Fungua programu ya GBTF kwa maelezo." },
    "contract.pending": {
      title: "Makubaliano ya mshirika yanasubiri saini yako",
      body: "{name} amesaini makubaliano ya mshirika wa GBTF. Fungua mkataba unaosubiri na uongeze maelezo, saini na tarehe ya mwawakilishi aliyeidhinishwa.",
    },
    "contract.signed": {
      title: "Makubaliano ya mshirika yamesainiwa",
      body: "Saini yako imehifadhiwa. Mwawakilishi aliyeidhinishwa wa GBTF amearifiwa na lazima asaini kabla ya makubaliano haya kukamilika.",
    },
    "contract.complete": {
      title: "Makubaliano ya mshirika yamekamilika",
      body: "{name} amesaini kama mwawakilishi aliyeidhinishwa wa GBTF. Makubaliano yako ya mshirika yamekamilika.",
    },
    "faith.accepted": { title: "Tamko la imani limepokelewa", body: "Ukubali wako wa tamko la imani umehifadhiwa kwenye hifadhidata ya GBTF." },
    "post.submitted": { title: "Chapisho la umma linasubiri idhini", body: "{title} limetumwa na linasubiri idhini ya Super Admin." },
    "post.approved": { title: "Chapisho la umma limeidhinishwa", body: "{title} limeidhinishwa na sasa linaonekana kwenye ukurasa wa mwanzo wa GBTF." },
    "post.rejected": { title: "Chapisho la umma halikuidhinishwa", body: "{title} halikuidhinishwa. Fungua programu ya GBTF kwa maelezo." },
    "payment.review": { title: "Malipo ya GBTF yanasubiri ukaguzi wako", body: "Malipo {reference} ya {amount} USD yanasubiri ukaguzi wako. Fungua Kagua, kisha saini risiti." },
    "payment.received": { title: "Risiti ya malipo ya GBTF imesainiwa", body: "{name} amesaini risiti ya malipo {reference}." },
    "payment.admin": { title: "Risiti ya malipo ya GBTF imehifadhiwa", body: "Risiti iliyosainiwa ya malipo {reference} imehifadhiwa kwenye dashibodi ya Super Admin." },
  },
  pt: {
    "report.submitted": { title: "Relatório recebido", body: "O seu relatório GBTF foi recebido e guardado na base de dados GBTF." },
    "report.under_review": { title: "Relatório em análise", body: "O seu relatório está agora em análise." },
    "report.approved": { title: "Relatório aprovado", body: "O seu relatório foi aprovado." },
    "report.approvedMany": { title: "Relatórios aprovados", body: "{count} dos seus relatórios foram aprovados." },
    "report.rejected": { title: "Relatório rejeitado", body: "O seu relatório não foi aprovado. Abra a aplicação GBTF para ver os detalhes." },
    "report.returned": { title: "Relatório devolvido para correção", body: "Um revisor devolveu o seu relatório para correção. Abra a aplicação GBTF para ler as notas." },
    "report.waiting": { title: "Novo relatório para rever", body: "Um novo relatório GBTF aguarda a sua revisão." },
    "travel.submitted": { title: "Pedido de viagem recebido", body: "O seu pedido de fundos de viagem foi recebido e guardado na base de dados GBTF." },
    "travel.under_review": { title: "Pedido de viagem em análise", body: "O seu pedido de fundos de viagem está agora em análise." },
    "travel.approved": { title: "Pedido de viagem aprovado", body: "O seu pedido de fundos de viagem foi aprovado." },
    "travel.rejected": { title: "Pedido de viagem rejeitado", body: "O seu pedido de fundos de viagem não foi aprovado. Abra a aplicação GBTF para ver os detalhes." },
    "contract.pending": {
      title: "Acordo de associado à espera da sua assinatura",
      body: "{name} assinou o acordo de associado GBTF. Abra o contrato pendente e adicione os dados, a assinatura e a data do representante autorizado.",
    },
    "contract.signed": {
      title: "Acordo de associado assinado",
      body: "A sua assinatura foi guardada. O representante GBTF autorizado foi notificado e deve assinar antes de este acordo ficar completo.",
    },
    "contract.complete": {
      title: "Acordo de associado concluído",
      body: "{name} assinou como representante GBTF autorizado. O seu acordo de associado está agora completo.",
    },
    "faith.accepted": { title: "Declaração de fé recebida", body: "A sua aceitação da declaração de fé está guardada na base de dados GBTF." },
    "post.submitted": { title: "Publicação pública à espera de aprovação", body: "{title} foi enviada e está à espera da aprovação do Super Admin." },
    "post.approved": { title: "Publicação pública aprovada", body: "{title} foi aprovada e já está visível na página inicial da GBTF." },
    "post.rejected": { title: "Publicação pública não aprovada", body: "{title} não foi aprovada. Abra a aplicação GBTF para ver os detalhes." },
    "payment.review": { title: "Pagamento GBTF à espera da sua revisão", body: "O pagamento {reference} de {amount} USD está à espera da sua revisão. Abra Rever e depois assine o recibo." },
    "payment.received": { title: "Recibo de pagamento GBTF assinado", body: "{name} assinou o recibo do pagamento {reference}." },
    "payment.admin": { title: "Recibo de pagamento GBTF guardado", body: "O recibo assinado do pagamento {reference} está guardado no painel do Super Admin." },
  },
  ar: {
    "report.submitted": { title: "تم استلام التقرير", body: "تم استلام تقرير GBTF الخاص بك وحفظه في قاعدة بيانات GBTF." },
    "report.under_review": { title: "التقرير قيد المراجعة", body: "تقريرك قيد المراجعة الآن." },
    "report.approved": { title: "تمت الموافقة على التقرير", body: "تمت الموافقة على تقريرك." },
    "report.approvedMany": { title: "تمت الموافقة على التقارير", body: "تمت الموافقة على {count} من تقاريرك." },
    "report.rejected": { title: "رُفض التقرير", body: "لم تتم الموافقة على تقريرك. افتح تطبيق GBTF للتفاصيل." },
    "report.returned": { title: "أُعيد التقرير للتعديل", body: "أعاد أحد المراجعين تقريرك للتعديل. افتح تطبيق GBTF لقراءة الملاحظات." },
    "report.waiting": { title: "تقرير جديد للمراجعة", body: "تقرير GBTF جديد بانتظار مراجعتك." },
    "travel.submitted": { title: "تم استلام طلب السفر", body: "تم استلام طلب أموال السفر الخاص بك وحفظه في قاعدة بيانات GBTF." },
    "travel.under_review": { title: "طلب السفر قيد المراجعة", body: "طلب أموال السفر الخاص بك قيد المراجعة الآن." },
    "travel.approved": { title: "تمت الموافقة على طلب السفر", body: "تمت الموافقة على طلب أموال السفر الخاص بك." },
    "travel.rejected": { title: "رُفض طلب السفر", body: "لم تتم الموافقة على طلب أموال السفر. افتح تطبيق GBTF للتفاصيل." },
    "contract.pending": {
      title: "اتفاقية الشريك بانتظار توقيعك",
      body: "وقّع {name} اتفاقية شريك GBTF. افتح العقد المعلق وأضف بيانات الممثل المخوّل وتوقيعه وتاريخه.",
    },
    "contract.signed": {
      title: "تم توقيع اتفاقية الشريك",
      body: "تم حفظ توقيعك. تم إبلاغ ممثل GBTF المخوّل ويجب أن يوقّع قبل اكتمال هذا الاتفاق.",
    },
    "contract.complete": {
      title: "اتفاقية الشريك مكتملة",
      body: "وقّع {name} بصفته ممثل GBTF المخوّل. اتفاقية الشريك الخاصة بك مكتملة الآن.",
    },
    "faith.accepted": { title: "تم استلام بيان الإيمان", body: "تم حفظ قبولك لبيان الإيمان في قاعدة بيانات GBTF." },
    "post.submitted": { title: "منشور عام بانتظار الموافقة", body: "تم إرسال {title} وهو بانتظار موافقة المشرف الأعلى." },
    "post.approved": { title: "تمت الموافقة على المنشور العام", body: "تمت الموافقة على {title} وهو ظاهر الآن في الصفحة الرئيسية لـ GBTF." },
    "post.rejected": { title: "لم تتم الموافقة على المنشور العام", body: "لم تتم الموافقة على {title}. افتح تطبيق GBTF للتفاصيل." },
    "payment.review": { title: "دفعة GBTF بانتظار مراجعتك", body: "الدفعة {reference} بمبلغ {amount} دولار أمريكي بانتظار مراجعتك. افتح مراجعة ثم وقّع الإيصال." },
    "payment.received": { title: "تم توقيع إيصال دفعة GBTF", body: "وقّع {name} إيصال الدفعة {reference}." },
    "payment.admin": { title: "تم حفظ إيصال دفعة GBTF", body: "تم حفظ الإيصال الموقّع للدفعة {reference} في لوحة المشرف الأعلى." },
  },
};

export function notificationCopy(language: string, key: string, vars: Record<string, string> = {}) {
  const pack = copy[language] ?? copy.en;
  const item = pack[key] ?? copy.en[key] ?? { title: key, body: key };
  const fill = (value: string) => value.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? "");
  return { title: fill(item.title), body: fill(item.body) };
}

export function reviewCopyKey(kind: "report" | "travel", status: string) {
  const normalized = status.toLowerCase();
  if (normalized === "approved") return `${kind}.approved`;
  if (normalized === "rejected") return `${kind}.rejected`;
  if (normalized === "returned" && kind === "report") return "report.returned";
  return `${kind}.under_review`;
}

const englishIndex = Object.entries(copy.en).map(([key, value]) => ({ key, title: value.title, body: value.body }));

const templates = englishIndex
  .filter((item) => item.body.includes("{"))
  .map((item) => {
    const names: string[] = [];
    const source = item.body
      .split(/(\{\w+\})/)
      .map((part) => {
        const name = /^\{(\w+)\}$/.exec(part)?.[1];
        if (!name) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        names.push(name);
        return "(.+?)";
      })
      .join("");
    return { ...item, names, pattern: new RegExp(`^${source}$`, "s") };
  });

export function hasNotificationCopy(language: string, key: string) {
  return Boolean(copy[language]?.[key]);
}

export function localizeStoredNotification(language: string, title: string, body: string) {
  if (language === "en") return { title, body };
  const exact = englishIndex.find((item) => item.title === title && item.body === body);
  if (exact) return notificationCopy(language, exact.key);
  for (const template of templates) {
    if (template.title !== title) continue;
    const match = template.pattern.exec(body);
    if (match) return notificationCopy(language, template.key, Object.fromEntries(template.names.map((name, index) => [name, match[index + 1]])));
  }
  const pending = /^(.+) signed the GBTF Associate Agreement\./.exec(body);
  if (title === "Associate Agreement waiting for your signature" && pending) {
    return notificationCopy(language, "contract.pending", { name: pending[1] });
  }
  const complete = /^(.+) signed as the authorized GBTF representative\./.exec(body);
  if (title === "Associate Agreement complete" && complete) {
    return notificationCopy(language, "contract.complete", { name: complete[1] });
  }
  const report = /^Your report is now (.+)\.$/.exec(body);
  if (report) return notificationCopy(language, reviewCopyKey("report", report[1].replaceAll(" ", "_").toUpperCase()));
  const travel = /^Your travel fund request is now (.+)\.$/.exec(body);
  if (travel) return notificationCopy(language, reviewCopyKey("travel", travel[1].replaceAll(" ", "_").toUpperCase()));
  const byTitle = englishIndex.find((item) => item.title === title);
  if (byTitle) return { title: notificationCopy(language, byTitle.key).title, body };
  return { title, body };
}
