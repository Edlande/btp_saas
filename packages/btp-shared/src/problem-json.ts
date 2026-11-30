export const PROBLEM_CONTENT_TYPE = 'application/problem+json';
export const PROBLEM_BASE_URI = 'https://api.neria.ci/problems';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  correlation_id: string;
  errors?: Record<string, string[]>;
}

export interface CreateProblemInput {
  slug: string;
  title: string;
  status: number;
  detail: string;
  correlationId: string;
  errors?: Record<string, string[]>;
}

/**
 * Construit une réponse d'erreur RFC 9457 (application/problem+json) en français.
 */
export function createProblemDetails(input: CreateProblemInput): ProblemDetails {
  const problem: ProblemDetails = {
    type: `${PROBLEM_BASE_URI}/${input.slug}`,
    title: input.title,
    status: input.status,
    detail: input.detail,
    correlation_id: input.correlationId,
  };

  if (input.errors && Object.keys(input.errors).length > 0) {
    problem.errors = input.errors;
  }

  return problem;
}

export const ProblemPresets = {
  validationError(
    detail: string,
    correlationId: string,
    errors?: Record<string, string[]>
  ): ProblemDetails {
    return createProblemDetails({
      slug: 'validation-error',
      title: 'Données invalides',
      status: 422,
      detail,
      correlationId,
      errors,
    });
  },

  unauthorized(correlationId: string, detail = 'Authentification requise ou jeton expiré.'): ProblemDetails {
    return createProblemDetails({
      slug: 'unauthorized',
      title: 'Non authentifié',
      status: 401,
      detail,
      correlationId,
    });
  },

  forbidden(
    correlationId: string,
    detail = 'Vous ne disposez pas des droits nécessaires pour cette ressource.'
  ): ProblemDetails {
    return createProblemDetails({
      slug: 'forbidden',
      title: 'Accès refusé',
      status: 403,
      detail,
      correlationId,
    });
  },

  notFound(correlationId: string, detail = 'Ressource introuvable.'): ProblemDetails {
    return createProblemDetails({
      slug: 'not-found',
      title: 'Ressource introuvable',
      status: 404,
      detail,
      correlationId,
    });
  },

  conflict(
    correlationId: string,
    detail = 'Conflit de version détecté. Veuillez rafraîchir la ressource.'
  ): ProblemDetails {
    return createProblemDetails({
      slug: 'conflict',
      title: 'Conflit de version',
      status: 409,
      detail,
      correlationId,
    });
  },

  tooManyRequests(
    correlationId: string,
    detail = 'Trop de requêtes effectuées. Veuillez patienter avant de réessayer.'
  ): ProblemDetails {
    return createProblemDetails({
      slug: 'too-many-requests',
      title: 'Limite de débit atteinte',
      status: 429,
      detail,
      correlationId,
    });
  },
} as const;
