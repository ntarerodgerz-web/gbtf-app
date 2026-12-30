import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { hasPermission, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { canAccessAdmin } from "../middleware/admin.js";
import { isDemoId, prisma } from "../lib/prisma.js";
import { hasFullDataAccess, isPlatformAdmin, reportScope, scopedWhere } from "../lib/reportAccess.js";
import { summarizeReports, summarySelect } from "../lib/reportView.js";
import { canCountersign } from "../lib/representatives.js";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

const defaultReport: Record<string, string> = {
  church_planter: "Church Planter",
  gbtf_trainer: "Trainer",
  national_coordinator: "National Coordinator",
  regional_director: "Regional Director",
  africa_director: "Continent Director",
};

const waiting = { in: ["SUBMITTED", "UNDER_REVIEW"] as ("SUBMITTED" | "UNDER_REVIEW")[] };

dashboardRouter.get("/", async (req: AuthedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const scope = await reportScope(auth);
    const has = (code: string) => isPlatformAdmin(auth) || hasPermission(auth, code);
    const countersign = canCountersign(auth.roles);
    const initiate = has("payments.initiate") || auth.roles.includes("financial_manager");
    const others: Prisma.ReportWhereInput = { OR: [{ userId: null }, { userId: { not: auth.sub } }] };
    const own = { userId: auth.sub, deletedAt: null };
    const none = Promise.resolve(0);
    const email = { equals: auth.email, mode: "insensitive" as const };

    const [roles, ownCounts, teamCounts, recent, travelMine, travelWaiting, contractsMine, contractsPending, paymentsToSign, paymentsOpen, beneficiaries, unread, faith] =
      await Promise.all([
        prisma.role.findMany({ where: { code: { in: auth.roles } }, select: { code: true, name: true } }),
        prisma.report.groupBy({ by: ["status"], where: own, _count: { _all: true } }),
        scope.canViewOthers ? prisma.report.groupBy({ by: ["status"], where: scopedWhere(scope, others), _count: { _all: true } }) : [],
        prisma.report.findMany({
          where: scope.canReview ? scopedWhere(scope, { AND: [others, { status: waiting }] }) : scope.canViewOthers ? scopedWhere(scope, others) : own,
          orderBy: { submittedAt: "desc" },
          take: 3,
          select: summarySelect,
        }),
        has("travel.submit") ? prisma.travelFundRequest.count({ where: { userId: auth.sub, archivedAt: null } }) : none,
        has("travel.review") ? prisma.travelFundRequest.count({ where: { archivedAt: null, status: waiting } }) : none,
        prisma.signedContract.count({ where: { userId: auth.sub, archivedAt: null } }),
        countersign ? prisma.signedContract.count({ where: { status: "PENDING" } }) : none,
        prisma.paymentInitiation.count({ where: { archivedAt: null, status: "PENDING_RECEIPT", OR: [{ receiverUserId: auth.sub }, { recipientEmail: email }] } }),
        initiate ? prisma.paymentInitiation.count({ where: { archivedAt: null, status: "PENDING_RECEIPT", OR: [{ senderUserId: auth.sub }, { managerEmail: email }] } }) : none,
        has("beneficiaries.submit") ? prisma.phoneBeneficiary.count({ where: { deletedAt: null } }) : none,
        prisma.notification.count({ where: { userId: auth.sub, readAt: null } }),
        prisma.faithAcceptance.count({ where: { userId: auth.sub, archivedAt: null } }),
      ]);

    const tally = (rows: { status: string; _count: { _all: number } }[]) => {
      const of = (status: string) => rows.find((row) => row.status === status)?._count._all ?? 0;
      return {
        total: rows.reduce((sum, row) => sum + row._count._all, 0),
        waiting: of("SUBMITTED") + of("UNDER_REVIEW"),
        approved: of("APPROVED"),
        returned: of("RETURNED"),
        rejected: of("REJECTED"),
      };
    };

    const access = [
      { key: "content", label: "Read news, events, and resources", allowed: true },
      { key: "faith", label: "Sign the Statement of Faith", allowed: true },
      { key: "posts", label: "Submit posts for approval", allowed: true },
      { key: "reports.submit", label: "Submit reports and follow their status", allowed: scope.canSubmit },
      { key: "reports.view", label: "View reports from other people", allowed: scope.canViewOthers },
      { key: "reports.review", label: "Review, approve, and return reports", allowed: scope.canReview },
      { key: "reports.compile", label: "Compile, download, and share report totals", allowed: scope.canReview },
      { key: "contracts.sign", label: "Sign contracts", allowed: has("contracts.sign") },
      { key: "contracts.countersign", label: "Countersign Associate Agreements", allowed: countersign },
      { key: "travel.submit", label: "Request travel funds", allowed: has("travel.submit") },
      { key: "travel.review", label: "Review and approve travel fund requests", allowed: has("travel.review") },
      { key: "payments.initiate", label: "Send payments", allowed: initiate },
      { key: "beneficiaries.submit", label: "Record phone beneficiaries", allowed: has("beneficiaries.submit") },
      { key: "admin.data", label: "View all records in the admin portal", allowed: hasFullDataAccess(auth) },
      { key: "admin.modify", label: "Manage app content and approve posts", allowed: has("admin.modify") || has("posts.approve") },
      { key: "platform.manage", label: "Manage users, roles, and settings", allowed: isPlatformAdmin(auth) },
    ];

    const { where: _where, ...reportAccess } = scope;
    res.json({
      isDemo: isDemoId(auth.sub),
      roles,
      defaultReportRole: auth.roles.map((role) => defaultReport[role]).find(Boolean) ?? "Church Planter",
      reports: { ...reportAccess, mine: tally(ownCounts), team: tally(teamCounts), recent: await summarizeReports(recent, auth.sub) },
      travel: { canSubmit: has("travel.submit"), canReview: has("travel.review"), mine: travelMine, waiting: travelWaiting },
      contracts: { canSign: has("contracts.sign"), canCountersign: countersign, mine: contractsMine, pending: contractsPending },
      payments: { canInitiate: initiate, toSign: paymentsToSign, open: paymentsOpen },
      beneficiaries: { canSubmit: has("beneficiaries.submit"), total: beneficiaries },
      trainer: auth.roles.includes("gbtf_trainer") || isPlatformAdmin(auth),
      faithSigned: faith > 0,
      unread,
      adminPortal: canAccessAdmin(auth.roles, auth.permissions),
      access,
    });
  } catch (error) {
    next(error);
  }
});
