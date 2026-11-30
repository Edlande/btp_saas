/**
 * Helpers de cloisonnement multi-tenant (`organization_id`) compatibles Prisma Client Extensions.
 */

export interface TenantContext {
  organizationId: string;
  userId: string;
  isSuperAdmin?: boolean;
}

const DEFAULT_EXCLUDED_MODELS = new Set<string>([
  'ProcessedEvent',
  'IdempotencyKey',
  'NotificationTemplate',
]);

const READ_OPERATIONS = new Set<string>([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
]);

const MUTATION_WHERE_OPERATIONS = new Set<string>([
  'update',
  'updateMany',
  'delete',
  'deleteMany',
]);

/**
 * Vérifie explicitement qu'une ressource appartient bien au tenant courant (sauf Super-Admin).
 */
export function assertTenantAccess(
  context: TenantContext,
  resourceOrganizationId: string
): void {
  if (context.isSuperAdmin) {
    return;
  }

  if (context.organizationId !== resourceOrganizationId) {
    throw new Error(
      `Violation de cloisonnement multi-tenant : accès interdit à l'organisation ${resourceOrganizationId}.`
    );
  }
}

/**
 * Injecte `organization_id` dans les arguments d'une requête Prisma afin d'imposer un Global Scope automatique.
 */
export function applyOrganizationScopeToArgs(
  operation: string,
  args: Record<string, unknown> | undefined,
  organizationId: string
): Record<string, unknown> {
  const nextArgs: Record<string, unknown> = { ...(args ?? {}) };

  if (READ_OPERATIONS.has(operation) || MUTATION_WHERE_OPERATIONS.has(operation)) {
    const existingWhere = (nextArgs['where'] as Record<string, unknown> | undefined) ?? {};
    nextArgs['where'] = {
      ...existingWhere,
      organization_id: organizationId,
    };
    return nextArgs;
  }

  if (operation === 'create') {
    const existingData = (nextArgs['data'] as Record<string, unknown> | undefined) ?? {};
    nextArgs['data'] = {
      ...existingData,
      organization_id: organizationId,
    };
    return nextArgs;
  }

  if (operation === 'createMany') {
    const rawData = nextArgs['data'];
    if (Array.isArray(rawData)) {
      nextArgs['data'] = rawData.map((row) => ({
        ...(row as Record<string, unknown>),
        organization_id: organizationId,
      }));
    } else if (rawData && typeof rawData === 'object') {
      nextArgs['data'] = {
        ...(rawData as Record<string, unknown>),
        organization_id: organizationId,
      };
    }
    return nextArgs;
  }

  return nextArgs;
}

/**
 * Construit un objet d'extension compatible avec `prisma.$extends(withOrganizationScope(organizationId))`.
 */
export function withOrganizationScope(
  organizationId: string,
  excludedModels: ReadonlySet<string> = DEFAULT_EXCLUDED_MODELS
) {
  if (!organizationId) {
    throw new Error('organizationId est obligatoire pour activer le scope multi-tenant.');
  }

  return {
    name: 'withOrganizationScope',
    query: {
      $allModels: {
        async $allOperations({
          model,
          operation,
          args,
          query,
        }: {
          model: string;
          operation: string;
          args: Record<string, unknown>;
          query: (nextArgs: Record<string, unknown>) => Promise<unknown>;
        }) {
          if (excludedModels.has(model)) {
            return query(args);
          }
          const scopedArgs = applyOrganizationScopeToArgs(operation, args, organizationId);
          return query(scopedArgs);
        },
      },
    },
  };
}
