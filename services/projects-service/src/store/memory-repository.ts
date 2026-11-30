import { createHash, randomBytes } from 'node:crypto';
import { v7 as uuidv7 } from 'uuid';
import {
  assertTenantAccess,
  buildOutboxRecord,
  type OutboxRecord,
  type TenantContext,
} from '@neria/btp-shared';
import {
  computeWeightedProgress,
  evaluateBudgetThresholds,
  getMilestoneTemplateByCode,
  SYSTEM_MILESTONE_TEMPLATES,
  validateMilestoneWeightsSum,
} from '../domain/templates.js';

export type ConstructionType = 'villa' | 'immeuble' | 'renovation' | 'autre';
export type ProjectStatus = 'active' | 'paused' | 'completed' | 'archived';
export type MilestoneStatus =
  | 'upcoming'
  | 'in_progress'
  | 'completed'
  | 'validated'
  | 'contested'
  | 'delayed';
export type ProjectRole = 'owner' | 'contractor' | 'architect' | 'inspector';

export interface ProjectRecord {
  id: string;
  organization_id: string;
  name: string;
  construction_type: ConstructionType;
  address_text: string | null;
  city: string;
  commune: string | null;
  latitude: number;
  longitude: number;
  geofence_radius_m: number;
  planned_budget_fcfa: number;
  global_progress_pct: number;
  status: ProjectStatus;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface MilestoneRecord {
  id: string;
  organization_id: string;
  project_id: string;
  title: string;
  order_index: number;
  weight_pct: number;
  progress_pct: number;
  status: MilestoneStatus;
  completed_at: string | null;
  auto_validate_at: string | null;
  version: number;
}

export interface MilestoneValidationRecord {
  id: string;
  organization_id: string;
  milestone_id: string;
  actor_user_id: string;
  decision: 'approved' | 'contested' | 'response_added' | 'auto_validated';
  comment: string | null;
  created_at: string;
}

export interface ProjectMemberRecord {
  id: string;
  organization_id: string;
  project_id: string;
  user_id: string;
  project_role: ProjectRole;
  joined_at: string;
  revoked_at: string | null;
}

export interface ProjectInvitationRecord {
  id: string;
  organization_id: string;
  project_id: string;
  phone_e164: string | null;
  email: string | null;
  project_role: ProjectRole;
  token_hash: string;
  channel: 'whatsapp' | 'sms' | 'email';
  status: 'pending' | 'accepted' | 'expired';
  expires_at: string;
  created_at: string;
}

export interface BudgetLineRecord {
  id: string;
  organization_id: string;
  project_id: string;
  label: string;
  planned_amount_fcfa: number;
  spent_amount_fcfa: number;
  alert_90_sent: boolean;
  alert_100_sent: boolean;
}

export interface ExpenseRecord {
  id: string;
  organization_id: string;
  project_id: string;
  budget_line_id: string;
  amount_fcfa: number;
  expense_date: string;
  description: string;
  attachment_media_id: string | null;
  declared_by_user_id: string;
  created_at: string;
}

export interface PaymentScheduleRecord {
  id: string;
  organization_id: string;
  project_id: string;
  milestone_id: string;
  expected_amount_fcfa: number;
  paid_amount_fcfa: number;
  status: 'planned' | 'declared_paid' | 'confirmed';
  declared_by_user_id: string | null;
  confirmed_by_user_id: string | null;
  version: number;
}

export interface IdempotencyRecord {
  key: string;
  request_hash: string;
  response_status: number;
  response_body: unknown;
  expires_at: Date;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export class InMemoryProjectsRepository {
  readonly projects = new Map<string, ProjectRecord>();
  readonly milestones = new Map<string, MilestoneRecord>();
  readonly milestoneValidations: MilestoneValidationRecord[] = [];
  readonly projectMembers: ProjectMemberRecord[] = [];
  readonly projectInvitations: ProjectInvitationRecord[] = [];
  readonly budgetLines = new Map<string, BudgetLineRecord>();
  readonly expenses: ExpenseRecord[] = [];
  readonly paymentSchedules = new Map<string, PaymentScheduleRecord>();
  readonly outboxEvents: OutboxRecord[] = [];
  readonly idempotencyKeys = new Map<string, IdempotencyRecord>();

  listMilestoneTemplates() {
    return SYSTEM_MILESTONE_TEMPLATES;
  }

  createProject(input: {
    tenant: TenantContext;
    name: string;
    constructionType: ConstructionType;
    addressText?: string;
    city: string;
    commune?: string;
    latitude: number;
    longitude: number;
    geofenceRadiusM: number;
    milestoneTemplateCode?: 'villa' | 'immeuble' | 'renovation';
    plannedBudgetFcfa: number;
    correlationId: string;
  }): { project: ProjectRecord; milestones: MilestoneRecord[] } {
    const now = new Date();
    const iso = now.toISOString();

    const templateCode =
      input.milestoneTemplateCode ??
      (input.constructionType === 'autre' ? 'villa' : input.constructionType);
    const template = getMilestoneTemplateByCode(templateCode);
    if (!template || !validateMilestoneWeightsSum(template.items)) {
      throw new Error('Modèle de jalons invalide : la somme des poids doit être égale à 100 %.');
    }

    const project: ProjectRecord = {
      id: uuidv7(),
      organization_id: input.tenant.organizationId,
      name: input.name,
      construction_type: input.constructionType,
      address_text: input.addressText ?? null,
      city: input.city,
      commune: input.commune ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      geofence_radius_m: input.geofenceRadiusM,
      planned_budget_fcfa: input.plannedBudgetFcfa,
      global_progress_pct: 0,
      status: 'active',
      version: 1,
      created_at: iso,
      updated_at: iso,
    };
    this.projects.set(project.id, project);

    const createdMilestones: MilestoneRecord[] = template.items.map((item) => {
      const m: MilestoneRecord = {
        id: uuidv7(),
        organization_id: input.tenant.organizationId,
        project_id: project.id,
        title: item.title,
        order_index: item.order,
        weight_pct: item.weight_pct,
        progress_pct: 0,
        status: 'upcoming',
        completed_at: null,
        auto_validate_at: null,
        version: 1,
      };
      this.milestones.set(m.id, m);
      return m;
    });

    const ownerMember: ProjectMemberRecord = {
      id: uuidv7(),
      organization_id: input.tenant.organizationId,
      project_id: project.id,
      user_id: input.tenant.userId,
      project_role: 'owner',
      joined_at: iso,
      revoked_at: null,
    };
    this.projectMembers.push(ownerMember);

    this.recordOutbox({
      eventType: 'ProjectCreated',
      organizationId: project.organization_id,
      projectId: project.id,
      correlationId: input.correlationId,
      payload: {
        project_id: project.id,
        organization_id: project.organization_id,
        owner_user_id: ownerMember.user_id,
        name: project.name,
        construction_type: project.construction_type,
        latitude: project.latitude,
        longitude: project.longitude,
        geofence_radius_m: project.geofence_radius_m,
        planned_budget_fcfa: project.planned_budget_fcfa,
      },
      now,
    });

    this.recordOutbox({
      eventType: 'MemberGranted',
      organizationId: project.organization_id,
      projectId: project.id,
      correlationId: input.correlationId,
      payload: {
        project_id: project.id,
        user_id: ownerMember.user_id,
        project_role: ownerMember.project_role,
      },
      now,
    });

    return { project, milestones: createdMilestones };
  }

  listProjectsForTenant(tenant: TenantContext): ProjectRecord[] {
    const result: ProjectRecord[] = [];
    for (const p of this.projects.values()) {
      if (tenant.isSuperAdmin || p.organization_id === tenant.organizationId) {
        result.push(p);
      }
    }
    return result;
  }

  getProjectOrThrow(tenant: TenantContext, projectId: string): ProjectRecord | null {
    const project = this.projects.get(projectId);
    if (!project) {
      return null;
    }
    assertTenantAccess(tenant, project.organization_id);
    return project;
  }

  getProjectMilestones(projectId: string): MilestoneRecord[] {
    return Array.from(this.milestones.values())
      .filter((m) => m.project_id === projectId)
      .sort((a, b) => a.order_index - b.order_index);
  }

  getProjectMembers(projectId: string): ProjectMemberRecord[] {
    return this.projectMembers.filter((m) => m.project_id === projectId && m.revoked_at === null);
  }

  getProjectBudgetLines(projectId: string): BudgetLineRecord[] {
    return Array.from(this.budgetLines.values()).filter((b) => b.project_id === projectId);
  }

  updateProjectLocation(input: {
    tenant: TenantContext;
    projectId: string;
    expectedVersion: number;
    latitude: number;
    longitude: number;
    geofenceRadiusM: number;
    correlationId: string;
  }): { status: 'not_found' } | { status: 'conflict'; currentVersion: number } | { status: 'ok'; project: ProjectRecord } {
    const project = this.getProjectOrThrow(input.tenant, input.projectId);
    if (!project) {
      return { status: 'not_found' };
    }
    if (project.version !== input.expectedVersion) {
      return { status: 'conflict', currentVersion: project.version };
    }

    const now = new Date();
    project.latitude = input.latitude;
    project.longitude = input.longitude;
    project.geofence_radius_m = input.geofenceRadiusM;
    project.version += 1;
    project.updated_at = now.toISOString();

    this.recordOutbox({
      eventType: 'ProjectLocationUpdated',
      organizationId: project.organization_id,
      projectId: project.id,
      correlationId: input.correlationId,
      payload: {
        project_id: project.id,
        latitude: project.latitude,
        longitude: project.longitude,
        geofence_radius_m: project.geofence_radius_m,
        version: project.version,
      },
      now,
    });

    return { status: 'ok', project };
  }

  inviteMember(input: {
    tenant: TenantContext;
    projectId: string;
    phoneE164?: string;
    email?: string;
    userId?: string;
    projectRole: ProjectRole;
    channel: 'whatsapp' | 'sms' | 'email';
    correlationId: string;
  }): { invitation: ProjectInvitationRecord; member?: ProjectMemberRecord } | null {
    const project = this.getProjectOrThrow(input.tenant, input.projectId);
    if (!project) {
      return null;
    }

    const now = new Date();
    const rawToken = randomBytes(24).toString('base64url');
    const invitation: ProjectInvitationRecord = {
      id: uuidv7(),
      organization_id: project.organization_id,
      project_id: project.id,
      phone_e164: input.phoneE164 ?? null,
      email: input.email ?? null,
      project_role: input.projectRole,
      token_hash: sha256Hex(rawToken),
      channel: input.channel,
      status: input.userId ? 'accepted' : 'pending',
      expires_at: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      created_at: now.toISOString(),
    };
    this.projectInvitations.push(invitation);

    let member: ProjectMemberRecord | undefined;
    if (input.userId) {
      const existing = this.projectMembers.find(
        (m) => m.project_id === project.id && m.user_id === input.userId
      );
      if (existing) {
        existing.project_role = input.projectRole;
        existing.revoked_at = null;
        member = existing;
      } else {
        member = {
          id: uuidv7(),
          organization_id: project.organization_id,
          project_id: project.id,
          user_id: input.userId,
          project_role: input.projectRole,
          joined_at: now.toISOString(),
          revoked_at: null,
        };
        this.projectMembers.push(member);
      }

      this.recordOutbox({
        eventType: 'MemberGranted',
        organizationId: project.organization_id,
        projectId: project.id,
        correlationId: input.correlationId,
        payload: {
          project_id: project.id,
          user_id: member.user_id,
          project_role: member.project_role,
        },
        now,
      });
    }

    return { invitation, member };
  }

  revokeMember(input: {
    tenant: TenantContext;
    projectId: string;
    userId: string;
    correlationId: string;
  }): boolean {
    const project = this.getProjectOrThrow(input.tenant, input.projectId);
    if (!project) {
      return false;
    }

    const member = this.projectMembers.find(
      (m) => m.project_id === project.id && m.user_id === input.userId && m.revoked_at === null
    );
    if (!member) {
      return false;
    }

    const now = new Date();
    member.revoked_at = now.toISOString();

    this.recordOutbox({
      eventType: 'MemberRevoked',
      organizationId: project.organization_id,
      projectId: project.id,
      correlationId: input.correlationId,
      payload: {
        project_id: project.id,
        user_id: member.user_id,
        revoked_at: member.revoked_at,
      },
      now,
    });

    return true;
  }

  updateMilestone(input: {
    tenant: TenantContext;
    projectId: string;
    milestoneId: string;
    expectedVersion: number;
    progressPct?: number;
    status?: 'upcoming' | 'in_progress' | 'completed' | 'delayed';
    correlationId: string;
  }):
    | { status: 'not_found' }
    | { status: 'conflict'; currentVersion: number }
    | { status: 'ok'; milestone: MilestoneRecord; globalProgressPct: number } {
    const project = this.getProjectOrThrow(input.tenant, input.projectId);
    if (!project) {
      return { status: 'not_found' };
    }

    const milestone = this.milestones.get(input.milestoneId);
    if (!milestone || milestone.project_id !== project.id) {
      return { status: 'not_found' };
    }

    if (milestone.version !== input.expectedVersion) {
      return { status: 'conflict', currentVersion: milestone.version };
    }

    const now = new Date();
    if (input.progressPct !== undefined) {
      milestone.progress_pct = input.progressPct;
    }
    if (input.status !== undefined) {
      milestone.status = input.status;
    }
    if (milestone.progress_pct === 100 && milestone.status !== 'completed') {
      milestone.status = 'completed';
    }
    if (milestone.status === 'completed') {
      milestone.progress_pct = 100;
      milestone.completed_at = now.toISOString();
      // RG-05 : validation automatique J+7
      milestone.auto_validate_at = new Date(
        now.getTime() + 7 * 24 * 60 * 60 * 1000
      ).toISOString();
    }
    milestone.version += 1;

    // RG-02 : Recalcul de l'avancement global pondéré du projet
    const allMilestones = this.getProjectMilestones(project.id);
    project.global_progress_pct = computeWeightedProgress(allMilestones);
    project.updated_at = now.toISOString();

    this.recordOutbox({
      eventType: milestone.status === 'completed' ? 'MilestoneCompleted' : 'MilestoneProgressUpdated',
      organizationId: project.organization_id,
      projectId: project.id,
      correlationId: input.correlationId,
      payload: {
        project_id: project.id,
        milestone_id: milestone.id,
        progress_pct: milestone.progress_pct,
        status: milestone.status,
        global_progress_pct: project.global_progress_pct,
        version: milestone.version,
      },
      now,
    });

    return {
      status: 'ok',
      milestone,
      globalProgressPct: project.global_progress_pct,
    };
  }

  validateOrContestMilestone(input: {
    tenant: TenantContext;
    projectId: string;
    milestoneId: string;
    decision: 'approved' | 'contested';
    comment?: string;
    correlationId: string;
  }): { validation: MilestoneValidationRecord; milestone: MilestoneRecord } | null {
    const project = this.getProjectOrThrow(input.tenant, input.projectId);
    if (!project) {
      return null;
    }

    const milestone = this.milestones.get(input.milestoneId);
    if (!milestone || milestone.project_id !== project.id) {
      return null;
    }

    const now = new Date();
    const validation: MilestoneValidationRecord = {
      id: uuidv7(),
      organization_id: project.organization_id,
      milestone_id: milestone.id,
      actor_user_id: input.tenant.userId,
      decision: input.decision,
      comment: input.comment ?? null,
      created_at: now.toISOString(),
    };
    this.milestoneValidations.push(validation);

    milestone.status = input.decision === 'approved' ? 'validated' : 'contested';
    milestone.version += 1;

    this.recordOutbox({
      eventType: input.decision === 'approved' ? 'MilestoneValidated' : 'MilestoneContested',
      organizationId: project.organization_id,
      projectId: project.id,
      correlationId: input.correlationId,
      payload: {
        validation_id: validation.id,
        project_id: project.id,
        milestone_id: milestone.id,
        actor_user_id: validation.actor_user_id,
        decision: validation.decision,
        comment: validation.comment,
      },
      now,
    });

    return { validation, milestone };
  }

  createBudgetLine(input: {
    tenant: TenantContext;
    projectId: string;
    label: string;
    plannedAmountFcfa: number;
  }): BudgetLineRecord | null {
    const project = this.getProjectOrThrow(input.tenant, input.projectId);
    if (!project) {
      return null;
    }

    const line: BudgetLineRecord = {
      id: uuidv7(),
      organization_id: project.organization_id,
      project_id: project.id,
      label: input.label,
      planned_amount_fcfa: input.plannedAmountFcfa,
      spent_amount_fcfa: 0,
      alert_90_sent: false,
      alert_100_sent: false,
    };
    this.budgetLines.set(line.id, line);
    return line;
  }

  recordExpense(input: {
    tenant: TenantContext;
    projectId: string;
    budgetLineId: string;
    amountFcfa: number;
    expenseDate: string;
    description: string;
    attachmentMediaId?: string | null;
    correlationId: string;
  }):
    | { status: 'not_found' }
    | {
        status: 'ok';
        expense: ExpenseRecord;
        budgetLine: BudgetLineRecord;
        triggeredThresholds: Array<90 | 100>;
      } {
    const project = this.getProjectOrThrow(input.tenant, input.projectId);
    if (!project) {
      return { status: 'not_found' };
    }

    const line = this.budgetLines.get(input.budgetLineId);
    if (!line || line.project_id !== project.id) {
      return { status: 'not_found' };
    }

    const now = new Date();
    const expense: ExpenseRecord = {
      id: uuidv7(),
      organization_id: project.organization_id,
      project_id: project.id,
      budget_line_id: line.id,
      amount_fcfa: input.amountFcfa,
      expense_date: input.expenseDate,
      description: input.description,
      attachment_media_id: input.attachmentMediaId ?? null,
      declared_by_user_id: input.tenant.userId,
      created_at: now.toISOString(),
    };
    this.expenses.push(expense);

    line.spent_amount_fcfa += input.amountFcfa;

    // RG-30 : Évaluation des seuils 90 % et 100 %
    const evaluation = evaluateBudgetThresholds(
      line.planned_amount_fcfa,
      line.spent_amount_fcfa,
      line.alert_90_sent,
      line.alert_100_sent
    );
    line.alert_90_sent = evaluation.nextAlert90Sent;
    line.alert_100_sent = evaluation.nextAlert100Sent;

    for (const thresholdPct of evaluation.triggeredThresholds) {
      this.recordOutbox({
        eventType: 'BudgetThresholdExceeded',
        organizationId: project.organization_id,
        projectId: project.id,
        correlationId: input.correlationId,
        payload: {
          project_id: project.id,
          budget_line_id: line.id,
          budget_line_label: line.label,
          threshold_pct: thresholdPct,
          current_ratio_pct: evaluation.ratioPct,
          planned_amount_fcfa: line.planned_amount_fcfa,
          spent_amount_fcfa: line.spent_amount_fcfa,
        },
        now,
      });
    }

    return {
      status: 'ok',
      expense,
      budgetLine: line,
      triggeredThresholds: evaluation.triggeredThresholds,
    };
  }

  recordOutbox<TPayload extends Record<string, unknown>>(input: {
    eventType: string;
    organizationId: string;
    projectId?: string | null;
    correlationId: string;
    payload: TPayload;
    now?: Date;
  }): OutboxRecord<TPayload> {
    const record = buildOutboxRecord({
      domain: 'projects',
      eventType: input.eventType,
      producer: 'projects-service',
      correlationId: input.correlationId,
      organizationId: input.organizationId,
      projectId: input.projectId ?? null,
      payload: input.payload,
      now: input.now,
    });
    this.outboxEvents.push(record);
    return record;
  }
}
