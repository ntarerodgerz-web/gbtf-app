import { randomBytes } from "node:crypto";
import { unlink } from "node:fs/promises";
import bcrypt from "bcryptjs";
import type { Prisma, ReportStatus, ReportType } from "@prisma/client";
import { AppError } from "./errors.js";
import { storedFilePath } from "./files.js";
import { ensureCountry, findRegion } from "./geography.js";
import { notificationCopy } from "./notifyCopy.js";
import { DEMO_EMAIL_DOMAIN, DEMO_ID_PREFIX, inWorld, prisma } from "./prisma.js";
import { ensureLeaderPermissions } from "./reportAccess.js";

const SETTINGS_KEY = "app.demo";
const REFRESH_AFTER_MS = 24 * 3600_000;

type DemoAccount = { role: string; handle: string; firstName: string; lastName: string; country?: string; region?: string; summary: string };

export const demoAccounts: DemoAccount[] = [
  { role: "church_planter", handle: "planter", firstName: "Daniel", lastName: "Okello", country: "Uganda", summary: "Submits monthly reports and follows their review." },
  { role: "gbtf_trainer", handle: "trainer", firstName: "Grace", lastName: "Namuli", country: "Uganda", summary: "Submits training reports, requests travel funds, and signs payment receipts." },
  { role: "national_coordinator", handle: "national", firstName: "Samuel", lastName: "Kato", country: "Uganda", summary: "Reviews reports from planters and trainers in Uganda." },
  { role: "regional_director", handle: "regional", firstName: "Esther", lastName: "Wanjiru", country: "Kenya", region: "East & Central Africa", summary: "Reviews reports from across East & Central Africa." },
  { role: "africa_director", handle: "africa", firstName: "Joseph", lastName: "Mensah", country: "Ghana", summary: "Reviews reports from every region of Africa." },
  { role: "financial_manager", handle: "finance", firstName: "Ruth", lastName: "Banda", country: "Zambia", summary: "Reviews travel fund requests and sends payments." },
  { role: "super_administrator", handle: "admin", firstName: "Peter", lastName: "Mwangi", country: "Kenya", summary: "Has full access to reports, reviews, and approvals." },
  { role: "general_user", handle: "member", firstName: "Mary", lastName: "Phiri", country: "Malawi", summary: "Reads public content and signs the Statement of Faith." },
];

const emailFor = (handle: string) => `${handle}@${DEMO_EMAIL_DOMAIN}`;

type DemoSettings = { enabled?: boolean; seededAt?: string };

async function readSettings(): Promise<DemoSettings> {
  return inWorld(false, async () => ((await prisma.systemSetting.findUnique({ where: { key: SETTINGS_KEY } }))?.value ?? {}) as DemoSettings);
}

async function writeSettings(next: DemoSettings) {
  const value = { ...(await readSettings()), ...next };
  await inWorld(false, () => prisma.systemSetting.upsert({ where: { key: SETTINGS_KEY }, update: { value }, create: { key: SETTINGS_KEY, value } }));
  enabledCache = null;
  return value;
}

let enabledCache: { at: number; value: boolean } | null = null;

export async function demoEnabled() {
  if (enabledCache && Date.now() - enabledCache.at < 10_000) return enabledCache.value;
  const value = (await readSettings()).enabled !== false;
  enabledCache = { at: Date.now(), value };
  return value;
}

export async function setDemoEnabled(enabled: boolean) {
  await writeSettings({ enabled });
  if (!enabled) await inWorld(true, () => prisma.userSession.updateMany({ where: { revokedAt: null }, data: { revokedAt: new Date() } }));
}

export async function demoStatus() {
  const settings = await readSettings();
  return { enabled: settings.enabled !== false, seededAt: settings.seededAt ?? null, accounts: await listDemoAccounts() };
}

export async function listDemoAccounts() {
  const roles = new Map((await prisma.role.findMany({ select: { code: true, name: true } })).map((role) => [role.code, role.name]));
  return demoAccounts
    .filter((item) => roles.has(item.role))
    .map((item) => ({
      role: item.role,
      roleName: roles.get(item.role)!,
      name: `${item.firstName} ${item.lastName}`,
      email: emailFor(item.handle),
      place: item.region ?? item.country ?? "",
      summary: item.summary,
    }));
}

async function ensureAccounts() {
  const ids = new Map<string, string>();
  let passwordHash = "";
  for (const account of demoAccounts) {
    const email = emailFor(account.handle);
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      ids.set(account.role, existing.id);
      continue;
    }
    const role = await prisma.role.findUnique({ where: { code: account.role } });
    if (!role) continue;
    // Demo accounts open from the demo list only, so nobody knows this password.
    passwordHash ||= await bcrypt.hash(randomBytes(32).toString("hex"), 10);
    const country = await ensureCountry(account.country);
    const regionId = account.region ? ((await findRegion(account.region))?.id ?? null) : (country?.regionId ?? null);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        profile: { create: { firstName: account.firstName, lastName: account.lastName, phone: "+256 700000000", countryId: country?.id, regionId } },
        roles: { create: { roleId: role.id } },
        ...(country && account.role === "national_coordinator" ? { countryAssignments: { create: { countryId: country.id } } } : {}),
        ...(regionId && account.role === "regional_director" ? { regionAssignments: { create: { regionId } } } : {}),
      },
    });
    ids.set(account.role, user.id);
  }
  return ids;
}

// Every delete below runs in the demo world, which limits it to demo records.
async function clearDemoContent() {
  const files = await prisma.uploadedFile.findMany({ where: { id: { startsWith: DEMO_ID_PREFIX } }, select: { storageKey: true } });
  await prisma.notificationDelivery.deleteMany({});
  await prisma.notification.deleteMany({});
  await prisma.notificationPreference.deleteMany({});
  await prisma.reportAttachment.deleteMany({});
  await prisma.reportApproval.deleteMany({});
  await prisma.reportStatusHistory.deleteMany({});
  await prisma.churchPlanterReport.deleteMany({});
  await prisma.trainerReport.deleteMany({});
  await prisma.nationalCoordinatorReport.deleteMany({});
  await prisma.regionalDirectorReport.deleteMany({});
  await prisma.continentalDirectorReport.deleteMany({});
  await prisma.report.deleteMany({});
  await prisma.travelApproval.deleteMany({});
  await prisma.travelFundRequest.deleteMany({});
  await prisma.signedContract.deleteMany({});
  await prisma.faithAcceptance.deleteMany({});
  await prisma.paymentInitiation.deleteMany({});
  await prisma.trainer.deleteMany({});
  await prisma.phoneBeneficiary.deleteMany({});
  await prisma.formSubmission.deleteMany({});
  await prisma.lastFormInput.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.device.deleteMany({});
  await prisma.event.deleteMany({});
  await prisma.announcement.deleteMany({});
  await prisma.uploadedFile.deleteMany({});
  await prisma.userSession.deleteMany({ where: { OR: [{ revokedAt: { not: null } }, { expiresAt: { lt: new Date() } }] } });
  await prisma.translationRecord.deleteMany({ where: { entityId: { startsWith: DEMO_ID_PREFIX } } });
  await Promise.all(files.map((file) => unlink(storedFilePath(file.storageKey)).catch(() => undefined)));
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
const daysAhead = (days: number) => daysAgo(-days);

async function seedContent(ids: Map<string, string>) {
  const id = (role: string) => ids.get(role) ?? null;
  const year = String(new Date().getFullYear());

  type Sample = {
    type: ReportType;
    country?: string;
    city?: string;
    name: [string, string];
    owner?: string;
    age: number;
    status?: ReportStatus;
    review?: [string, string?];
    language?: string;
    data: Record<string, unknown>;
  };

  const counts = (n: number) => ({
    quarter: "Q4",
    year,
    salvations: 12 * n,
    baptisms: 7 * n,
    newTrainers: n,
    totalTrainers: 4 * n,
    newChurchesPlanters: n,
    coursesCovered: "Old Testament Survey and Church Planting",
    courseCount: 2,
    studentCount: 15 * n,
  });
  const plant = (churchName: string, division: string, saved: number, activities: string, testimony?: string, prayerRequest?: string) => ({
    churchName,
    continentalDivision: division,
    peopleSaved: saved,
    peopleBaptized: Math.floor(saved / 2),
    activities,
    testimony,
    prayerRequest,
  });

  const samples: Sample[] = [
    {
      type: "CHURCH_PLANTER_MONTHLY", owner: "church_planter", name: ["Daniel", "Okello"], country: "Uganda", city: "Gulu", age: 1,
      data: plant("Sample Grace Baptist Church", "East Africa", 6, "We visited twelve homes and held four Sunday services. A new Bible study started on Wednesday evenings.", "Two families who joined last month now attend every week.", "Please pray for a larger meeting place."),
    },
    {
      type: "TRAINER_QUARTERLY", owner: "gbtf_trainer", name: ["Grace", "Namuli"], country: "Uganda", city: "Mbale", age: 2,
      data: { quarter: "Q4", year, trainingDate: daysAgo(10), coursesCovered: "New Testament Survey", courseCount: 1, studentCount: 24 },
    },
    {
      type: "CHURCH_PLANTER_MONTHLY", name: ["Moses", "Ssebunya"], country: "Uganda", city: "Masaka", age: 3, status: "UNDER_REVIEW",
      review: ["national_coordinator", "Thank you. I will confirm the baptism numbers this week."],
      data: plant("Sample Hope Church", "East Africa", 9, "Our team shared the gospel at the weekly market and started a children's class.", undefined, "Pray for wisdom as we train new leaders."),
    },
    {
      type: "TRAINER_QUARTERLY", name: ["Isaac", "Mugisha"], country: "Uganda", city: "Mbarara", age: 5,
      data: { quarter: "Q4", year, trainingDate: daysAgo(14), coursesCovered: "Pastoral Ministry and Bible Interpretation", courseCount: 2, studentCount: 31 },
    },
    {
      type: "CHURCH_PLANTER_MONTHLY", name: ["Jean", "Habimana"], country: "Rwanda", city: "Huye", age: 4, language: "fr",
      data: plant("Église baptiste exemple", "East Africa", 5, "Nous avons visité dix familles et organisé une étude biblique chaque semaine.", "Trois jeunes ont donné leur vie à Christ ce mois-ci.", "Priez pour les nouveaux croyants de notre village."),
    },
    {
      type: "CHURCH_PLANTER_MONTHLY", name: ["Amani", "Mollel"], country: "Tanzania", city: "Arusha", age: 6, language: "sw",
      data: plant("Kanisa la Mfano", "East Africa", 4, "Tulitembelea nyumba kumi na kufundisha Biblia kila Jumapili.", "Familia mbili zimejiunga na kanisa letu mwezi huu.", "Tuombeeni ili tupate mahali pa kukutania."),
    },
    {
      type: "NATIONAL_COORDINATOR", owner: "national_coordinator", name: ["Samuel", "Kato"], country: "Uganda", city: "Kampala", age: 2,
      data: { ...counts(4), totalChurchesPlanters: 18 },
    },
    {
      type: "NATIONAL_COORDINATOR", name: ["James", "Otieno"], country: "Kenya", city: "Kisumu", age: 7,
      data: { ...counts(3), totalChurchesPlanters: 14 },
    },
    {
      type: "REGIONAL_DIRECTOR", owner: "regional_director", name: ["Esther", "Wanjiru"], country: "Kenya", city: "Nairobi", age: 3,
      data: { ...counts(10), areaOfOperation: "East & Central Africa", churchPlanterCount: 64, nationalCoordinatorCount: 7 },
    },
    {
      type: "REGIONAL_DIRECTOR", name: ["Kofi", "Asante"], country: "Ghana", city: "Accra", age: 5,
      data: { ...counts(8), areaOfOperation: "West Africa", churchPlanterCount: 48, nationalCoordinatorCount: 6 },
    },
    {
      type: "CHURCH_PLANTER_MONTHLY", name: ["Chanda", "Mulenga"], country: "Zambia", city: "Ndola", age: 6,
      data: plant("Sample Living Water Church", "Southern Africa", 8, "We completed the roof of our meeting hall and held an outreach in two nearby villages.", "A village elder invited us to teach in his community."),
    },
    {
      type: "TRAINER_QUARTERLY", name: ["Emeka", "Okafor"], country: "Nigeria", city: "Jos", age: 8,
      data: { quarter: "Q4", year, trainingDate: daysAgo(20), coursesCovered: "Christian Doctrine", courseCount: 1, studentCount: 40 },
    },
    {
      type: "CONTINENTAL_DIRECTOR", owner: "africa_director", name: ["Joseph", "Mensah"], country: "Ghana", city: "Accra", age: 4,
      data: { ...counts(25), areaOfOperation: "Africa", churchPlanterCount: 180, nationalCoordinatorCount: 22 },
    },
    {
      type: "CHURCH_PLANTER_MONTHLY", owner: "church_planter", name: ["Daniel", "Okello"], country: "Uganda", city: "Gulu", age: 31, status: "RETURNED",
      review: ["national_coordinator", "Please add the villages you visited and send the report again."],
      data: plant("Sample Grace Baptist Church", "East Africa", 3, "We held services and visited homes."),
    },
    {
      type: "CHURCH_PLANTER_MONTHLY", owner: "church_planter", name: ["Daniel", "Okello"], country: "Uganda", city: "Gulu", age: 62, status: "APPROVED",
      review: ["national_coordinator", "Well done. Thank you for the clear report."],
      data: plant("Sample Grace Baptist Church", "East Africa", 7, "We held four Sunday services and a baptism service at the river.", "Several neighbours came to church for the first time."),
    },
    {
      type: "TRAINER_QUARTERLY", owner: "gbtf_trainer", name: ["Grace", "Namuli"], country: "Uganda", city: "Mbale", age: 95, status: "APPROVED",
      review: ["national_coordinator", "Approved. Thank you for your faithful work."],
      data: { quarter: "Q3", year, trainingDate: daysAgo(100), coursesCovered: "Old Testament Survey", courseCount: 1, studentCount: 20 },
    },
    {
      type: "NATIONAL_COORDINATOR", owner: "national_coordinator", name: ["Samuel", "Kato"], country: "Uganda", city: "Kampala", age: 92, status: "APPROVED",
      review: ["regional_director", "Approved. Good progress this quarter."],
      data: { ...counts(3), quarter: "Q3", totalChurchesPlanters: 14 },
    },
    {
      type: "REGIONAL_DIRECTOR", owner: "regional_director", name: ["Esther", "Wanjiru"], country: "Kenya", city: "Nairobi", age: 90, status: "APPROVED",
      review: ["africa_director", "Approved with thanks."],
      data: { ...counts(9), quarter: "Q3", areaOfOperation: "East & Central Africa", churchPlanterCount: 54, nationalCoordinatorCount: 7 },
    },
    {
      type: "CONTINENTAL_DIRECTOR", owner: "africa_director", name: ["Joseph", "Mensah"], country: "Ghana", city: "Accra", age: 88, status: "APPROVED",
      review: ["super_administrator", "Approved."],
      data: { ...counts(22), quarter: "Q3", areaOfOperation: "Africa", churchPlanterCount: 155, nationalCoordinatorCount: 21 },
    },
    // Approved samples so compiled totals have something to show.
    ...(
      [
        ["Peter", "Ochieng", "Uganda", "Jinja", "Sample Faith Baptist Church", "East Africa", 11, 9, "national_coordinator"],
        ["Sarah", "Akello", "Uganda", "Lira", "Sample Bethel Church", "East Africa", 5, 12, "national_coordinator"],
        ["John", "Byaruhanga", "Uganda", "Fort Portal", "Sample Calvary Church", "East Africa", 8, 16, "national_coordinator"],
        ["Mary", "Wambui", "Kenya", "Nakuru", "Sample Emmanuel Church", "East Africa", 14, 10, "regional_director"],
        ["Eric", "Ndayisaba", "Burundi", "Gitega", "Sample New Life Church", "East Africa", 6, 13, "regional_director"],
        ["Yaw", "Boateng", "Ghana", "Kumasi", "Sample Cornerstone Church", "West Africa", 10, 11, "africa_director"],
        ["Thoko", "Chirwa", "Malawi", "Mzuzu", "Sample Victory Church", "Southern Africa", 7, 15, "africa_director"],
      ] as const
    ).map(([first, last, country, city, church, division, people, age, reviewer]): Sample => ({
      type: "CHURCH_PLANTER_MONTHLY", name: [first, last], country, city, age, status: "APPROVED", review: [reviewer],
      data: plant(church, division, people, "We held weekly services and visited homes in our community."),
    })),
  ];

  const notify = async (role: string, category: string, key: string, entityType: string, entityId: string, vars: Record<string, string> = {}, age = 0) => {
    const userId = id(role);
    if (!userId) return;
    const copy = notificationCopy("en", key, vars);
    await prisma.notification.create({
      data: { userId, category, ...copy, displayTitle: copy.title, displayBody: copy.body, entityType, entityId, emailStatus: "SKIPPED", pushStatus: "SKIPPED", createdAt: daysAgo(age) },
    });
  };

  const created: string[] = [];
  for (const sample of samples) {
    const country = await ensureCountry(sample.country);
    const submittedAt = daysAgo(sample.age);
    const status = sample.status ?? "SUBMITTED";
    const location = { street: "Sample Road 12", city: sample.city, country: sample.country };
    const person = { firstName: sample.name[0], lastName: sample.name[1], phone: "+256 700000000" };
    const reviewer = sample.review ? id(sample.review[0]) : null;
    const reviewedAt = daysAgo(Math.max(0, sample.age - 1));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const detail = { ...person, ...sample.data } as any;
    const child: Partial<Prisma.ReportUncheckedCreateInput> =
      sample.type === "CHURCH_PLANTER_MONTHLY"
        ? { churchPlanterReport: { create: { ...detail, locationJson: location, reportedOn: submittedAt } } }
        : sample.type === "TRAINER_QUARTERLY"
          ? { trainerReport: { create: { ...detail, locationJson: location } } }
          : sample.type === "NATIONAL_COORDINATOR"
            ? { nationalReport: { create: { ...detail, locationJson: location } } }
            : sample.type === "REGIONAL_DIRECTOR"
              ? { regionalReport: { create: { ...detail, addressJson: location } } }
              : { continentalReport: { create: { ...detail, addressJson: location } } };
    const continental = sample.type === "CONTINENTAL_DIRECTOR";
    const report = await prisma.report.create({
      data: {
        userId: sample.owner ? id(sample.owner) : null,
        reportType: sample.type,
        status,
        syncStatus: "NOT_APPLICABLE",
        countryId: continental ? null : country?.id,
        regionId: continental ? null : country?.regionId,
        submittedAt,
        originalLanguage: sample.language ?? "en",
        translationStatus: "ORIGINAL",
        ...child,
        ...(reviewer ? { approvals: { create: { actorId: reviewer, decision: status, notes: sample.review?.[1], createdAt: reviewedAt } } } : {}),
      },
    });
    created.push(report.id);
  }

  await notify("church_planter", "reports", "report.returned", "Report", created[13], {}, 30);
  await notify("gbtf_trainer", "reports", "report.approved", "Report", created[15], {}, 94);
  await notify("national_coordinator", "reports", "report.waiting", "Report", created[0], {}, 1);
  await notify("regional_director", "reports", "report.waiting", "Report", created[6], {}, 2);
  await notify("africa_director", "reports", "report.waiting", "Report", created[8], {}, 3);
  await notify("super_administrator", "reports", "report.waiting", "Report", created[12], {}, 4);

  const travel = (firstName: string, lastName: string, host: string, city: string, country: string, age: number, cost: number, owner?: string) => ({
    userId: owner ? id(owner) : null,
    firstName,
    lastName,
    email: emailFor(owner ? "trainer" : firstName.toLowerCase()),
    phone: "+256 700000000",
    classHostName: host,
    milesFromHome: 140,
    announced90Days: true,
    completedIn3Days: true,
    trainingStart: daysAhead(100 - age),
    trainingFinish: daysAhead(102 - age),
    hostCollectsFees: false,
    travelMethod: "Bus",
    busTicketCost: cost,
    locationJson: { city, country },
    totalTravelCost: cost,
    stayingAtHotel: true,
    hotelDays: 2,
    mealAllowance: 20,
    sleepLocation: "Hotel",
    hotelCostPerNight: 15,
    totalLodgingCost: 30,
    totalFundsRequested: cost + 50,
    additionalComments: "The class has twenty students from nearby villages.",
    createdAt: daysAgo(age),
  });
  await prisma.travelFundRequest.create({ data: travel("Grace", "Namuli", "Pastor Sample", "Soroti", "Uganda", 2, 30, "gbtf_trainer") });
  await prisma.travelFundRequest.create({ data: travel("Emeka", "Okafor", "Pastor Example", "Bauchi", "Nigeria", 4, 45) });
  const finance = id("financial_manager");
  const approved = await prisma.travelFundRequest.create({
    data: {
      ...travel("Grace", "Namuli", "Pastor Example", "Tororo", "Uganda", 60, 20, "gbtf_trainer"),
      status: "APPROVED",
      ...(finance ? { approvals: { create: { actorId: finance, decision: "APPROVED", notes: "Approved for this training." } } } : {}),
    },
  });
  await notify("gbtf_trainer", "travel", "travel.approved", "TravelFundRequest", approved.id, {}, 58);

  const payment = (reference: string, role: string, amount: number, age: number) => {
    const to = demoAccounts.find((item) => item.role === role)!;
    return {
      senderUserId: finance,
      receiverUserId: id(role),
      uniquePaymentReference: `DEMO-${reference}`,
      recipientFirstName: to.firstName,
      recipientLastName: to.lastName,
      recipientEmail: emailFor(to.handle),
      recipientCountry: to.country ?? "Uganda",
      paymentAmountUsd: amount,
      currencySent: "USD",
      paymentDate: daysAgo(age),
      paymentMethod: "Mobile Money",
      transactionReference: `SAMPLE-${reference}`,
      managerFirstName: "Ruth",
      managerLastName: "Banda",
      managerEmail: emailFor("finance"),
      initiatorVerified: true,
      termsAccepted: true,
      notes: "Sample payment for demonstration.",
      createdAt: daysAgo(age),
    };
  };
  const pending = await prisma.paymentInitiation.create({ data: payment("1001", "gbtf_trainer", 70, 1) });
  await notify("gbtf_trainer", "payments", "payment.review", "PaymentInitiation", pending.id, { reference: pending.uniquePaymentReference, amount: "70" }, 1);
  const received = await prisma.paymentInitiation.create({
    data: { ...payment("1000", "church_planter", 50, 20), status: "RECEIVED", receiverFirstName: "Daniel", receiverLastName: "Okello", receiverSignedAt: daysAgo(19) },
  });
  await notify("financial_manager", "payments", "payment.received", "PaymentInitiation", received.id, { name: "Daniel Okello", reference: received.uniquePaymentReference }, 19);
  await notify("super_administrator", "payments", "payment.admin", "PaymentInitiation", received.id, { reference: received.uniquePaymentReference }, 19);

  const templates = await prisma.contractTemplate.findMany({ include: { versions: { orderBy: { createdAt: "desc" }, take: 1 } } });
  const agreement = templates.find((item) => item.needsRepresentative)?.versions[0];
  if (agreement) {
    const contract = await prisma.signedContract.create({
      data: { userId: id("gbtf_trainer"), versionId: agreement.id, signerFirstName: "Grace", signerLastName: "Namuli", signedAt: daysAgo(3), status: "PENDING", createdAt: daysAgo(3) },
    });
    for (const role of ["national_coordinator", "regional_director", "africa_director", "super_administrator"]) {
      await notify(role, "contracts", "contract.pending", "SignedContract", contract.id, { name: "Grace Namuli" }, 3);
    }
  }
  const yearly = templates.find((item) => item.kind === "CHURCH_PLANTER_YEARLY")?.versions[0];
  if (yearly) {
    await prisma.signedContract.create({
      data: { userId: id("church_planter"), versionId: yearly.id, signerFirstName: "Daniel", signerLastName: "Okello", signedAt: daysAgo(40), calendarYear: year },
    });
  }

  await prisma.trainer.create({
    data: {
      userId: id("gbtf_trainer"),
      firstName: "Grace",
      lastName: "Namuli",
      email: emailFor("trainer"),
      phone: "+256 700000000",
      streetAddress: "Sample Road 12",
      cellDivision: "Central",
      cityDistrict: "Mbale",
      regionName: "Eastern",
      countryName: "Uganda",
      additionalResponsibility: "Trainer",
      areaOfOperation: "Eastern Uganda",
    },
  });
  await prisma.phoneBeneficiary.create({
    data: {
      firstName: "Moses",
      lastName: "Ssebunya",
      ministryName: "Sample Hope Church",
      whatsapp: "+256 700000001",
      alternatePhone: "+256 700000002",
      city: "Masaka",
      countryName: "Uganda",
      coordinatorFirstName: "Samuel",
      coordinatorLastName: "Kato",
      coordinatorWhatsapp: "+256 700000000",
      coordinatorAlternatePhone: "+256 700000003",
      coordinatorEmail: emailFor("national"),
    },
  });
}

let preparing: Promise<void> | null = null;

export function prepareDemo(reset = false) {
  preparing ??= (async () => {
    await inWorld(false, ensureLeaderPermissions);
    const { seededAt } = await readSettings();
    const stale = !seededAt || Date.now() - +new Date(seededAt) > REFRESH_AFTER_MS;
    await inWorld(true, async () => {
      const ids = await ensureAccounts();
      if (!reset && !stale) return;
      await clearDemoContent();
      await seedContent(ids);
    });
    if (reset || stale) await writeSettings({ seededAt: new Date().toISOString() });
  })().finally(() => {
    preparing = null;
  });
  return preparing;
}

export async function demoUserId(role: string) {
  if (!(await demoEnabled())) throw new AppError(403, "FORBIDDEN", "Demo accounts are turned off.");
  const account = demoAccounts.find((item) => item.role === role);
  if (!account) throw new AppError(404, "NOT_FOUND", "This demo account does not exist.");
  await prepareDemo();
  const user = await inWorld(true, () => prisma.user.findUnique({ where: { email: emailFor(account.handle) }, select: { id: true } }));
  if (!user) throw new AppError(404, "NOT_FOUND", "This demo account does not exist.");
  return user.id;
}
