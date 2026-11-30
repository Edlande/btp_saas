export interface WebSocketConnectionLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface ActiveWsSession {
  sessionId: string;
  projectId: string;
  userId: string;
  organizationId: string;
  connectedAt: Date;
  lastSeenAt: Date;
  socket: WebSocketConnectionLike;
}

export interface WsBroadcastEvent {
  type:
    | 'chat.message.created'
    | 'chat.channel.created'
    | 'chat.read.updated'
    | 'chat.presence.updated'
    | 'chat.member.revoked';
  project_id: string;
  channel_id?: string;
  occurred_at: string;
  payload: Record<string, unknown>;
}

export interface RevocationResult {
  projectId: string;
  userId: string;
  disconnectedSessions: number;
  revokedAt: string;
  elapsedMs: number;
}

/**
 * Hub temps réel prêt pour `@fastify/websocket` / Socket.IO.
 * Gère les sessions actives par projet et par utilisateur, la présence,
 * la diffusion en temps réel et la déconnexion forcée immédiate (< 10 s) sur `MemberRevoked`.
 */
export class WebSocketHub {
  private readonly sessions = new Map<string, ActiveWsSession>();
  private readonly lastSeenByUser = new Map<string, Date>();

  registerSession(input: {
    sessionId: string;
    projectId: string;
    userId: string;
    organizationId: string;
    socket: WebSocketConnectionLike;
    now?: Date;
  }): ActiveWsSession {
    const now = input.now ?? new Date();
    const session: ActiveWsSession = {
      sessionId: input.sessionId,
      projectId: input.projectId,
      userId: input.userId,
      organizationId: input.organizationId,
      connectedAt: now,
      lastSeenAt: now,
      socket: input.socket,
    };

    this.sessions.set(session.sessionId, session);
    this.lastSeenByUser.set(this.userKey(input.projectId, input.userId), now);

    this.broadcastToProject(input.projectId, {
      type: 'chat.presence.updated',
      project_id: input.projectId,
      occurred_at: now.toISOString(),
      payload: {
        user_id: input.userId,
        status: 'online',
        online_users: this.getOnlineUserIds(input.projectId),
      },
    });

    return session;
  }

  unregisterSession(sessionId: string, now = new Date()): boolean {
    const existing = this.sessions.get(sessionId);
    if (!existing) {
      return false;
    }

    this.sessions.delete(sessionId);
    this.lastSeenByUser.set(this.userKey(existing.projectId, existing.userId), now);

    if (!this.isUserOnline(existing.projectId, existing.userId)) {
      this.broadcastToProject(existing.projectId, {
        type: 'chat.presence.updated',
        project_id: existing.projectId,
        occurred_at: now.toISOString(),
        payload: {
          user_id: existing.userId,
          status: 'offline',
          online_users: this.getOnlineUserIds(existing.projectId),
        },
      });
    }

    return true;
  }

  heartbeat(sessionId: string, now = new Date()): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return;
    }
    session.lastSeenAt = now;
    this.lastSeenByUser.set(this.userKey(session.projectId, session.userId), now);
  }

  getOnlineUserIds(projectId: string): string[] {
    const users = new Set<string>();
    for (const session of this.sessions.values()) {
      if (session.projectId === projectId) {
        users.add(session.userId);
      }
    }
    return [...users];
  }

  isUserOnline(projectId: string, userId: string): boolean {
    for (const session of this.sessions.values()) {
      if (session.projectId === projectId && session.userId === userId) {
        return true;
      }
    }
    return false;
  }

  getLastSeenAt(projectId: string, userId: string): Date | null {
    if (this.isUserOnline(projectId, userId)) {
      return new Date();
    }
    return this.lastSeenByUser.get(this.userKey(projectId, userId)) ?? null;
  }

  getActiveSessionCount(projectId?: string): number {
    if (!projectId) {
      return this.sessions.size;
    }
    let count = 0;
    for (const session of this.sessions.values()) {
      if (session.projectId === projectId) {
        count += 1;
      }
    }
    return count;
  }

  broadcastToProject(projectId: string, event: WsBroadcastEvent): number {
    const serialized = JSON.stringify(event);
    let delivered = 0;

    for (const session of this.sessions.values()) {
      if (session.projectId !== projectId) {
        continue;
      }
      try {
        session.socket.send(serialized);
        delivered += 1;
      } catch {
        // Ignore broken pipe; cleanup will happen on close/unregister.
      }
    }

    return delivered;
  }

  /**
   * Déconnecte immédiatement (< 10 s, synchrone en mémoire) toutes les sessions WebSocket
   * d'un utilisateur révoqué sur un projet donné (RG-41 / MemberRevoked).
   */
  forceDisconnectMember(
    projectId: string,
    userId: string,
    reason = 'Accès au projet révoqué (MemberRevoked)'
  ): RevocationResult {
    const startedAt = Date.now();
    const toDisconnect: ActiveWsSession[] = [];

    for (const session of this.sessions.values()) {
      if (session.projectId === projectId && session.userId === userId) {
        toDisconnect.push(session);
      }
    }

    const revokedAt = new Date().toISOString();
    const revocationFrame = JSON.stringify({
      type: 'chat.member.revoked',
      project_id: projectId,
      occurred_at: revokedAt,
      payload: {
        user_id: userId,
        reason,
      },
    } satisfies WsBroadcastEvent);

    for (const session of toDisconnect) {
      this.sessions.delete(session.sessionId);
      try {
        session.socket.send(revocationFrame);
      } catch {
        // Ignore send errors before closing.
      }
      try {
        session.socket.close(4003, reason);
      } catch {
        // Ignore close errors.
      }
    }

    return {
      projectId,
      userId,
      disconnectedSessions: toDisconnect.length,
      revokedAt,
      elapsedMs: Date.now() - startedAt,
    };
  }

  private userKey(projectId: string, userId: string): string {
    return `${projectId}:${userId}`;
  }
}
