// The company's people (GET /users, API repo api#56) and, for admins, pending invitations (API
// repo api#57), role changes and deactivation (API repo api#59). Returned, not kept: each screen asks when it opens, so the lists are never out of
// date and sign-out has nothing to clear.
import { defineStore } from 'pinia'

import { apiRequest, type Invitation, type Role, type User, type UserSession } from '@/api'

export const usePeopleStore = defineStore('people', () => {
  // Active people only: someone invited appears here once they've accepted.
  async function fetchAll(): Promise<User[]> {
    const data = await apiRequest<{ users: User[] }>('GET', '/users')
    return data.users
  }

  // The four below are admin-only; the API answers 403 to an agent.
  async function fetchInvitations(): Promise<Invitation[]> {
    const data = await apiRequest<{ invitations: Invitation[] }>('GET', '/invitations')
    return data.invitations
  }

  // The API emails the link. An address already in use anywhere is a 422.
  async function invite(emailAddress: string, role: Role): Promise<Invitation> {
    const data = await apiRequest<{ invitation: Invitation }>('POST', '/invitations', {
      email_address: emailAddress,
      role,
    })
    return data.invitation
  }

  // A fresh link; the old one stops working. Returns the invitation with its new sent time.
  async function resendInvitation(id: number): Promise<Invitation> {
    const data = await apiRequest<{ invitation: Invitation }>('POST', `/invitations/${id}/resend`)
    return data.invitation
  }

  async function cancelInvitation(id: number): Promise<void> {
    await apiRequest<void>('DELETE', `/invitations/${id}`)
  }

  // The four below (API repo api#59) are admin-only too. The API refuses demoting or deactivating
  // the company's last active admin with a 422.
  async function fetchDeactivated(): Promise<User[]> {
    const data = await apiRequest<{ users: User[] }>('GET', '/users?deactivated=1')
    return data.users
  }

  async function changeRole(id: number, role: Role): Promise<User> {
    const data = await apiRequest<{ user: User }>('PATCH', `/users/${id}`, { role })
    return data.user
  }

  // Ends all their sessions at once.
  async function deactivate(id: number): Promise<User> {
    const data = await apiRequest<{ user: User }>('POST', `/users/${id}/deactivate`)
    return data.user
  }

  async function reactivate(id: number): Promise<User> {
    const data = await apiRequest<{ user: User }>('POST', `/users/${id}/reactivate`)
    return data.user
  }

  // A user's sessions (API repo api#60), admins only. Ending your own current session signs you
  // out.
  async function fetchSessions(userId: number): Promise<UserSession[]> {
    const data = await apiRequest<{ sessions: UserSession[] }>('GET', `/users/${userId}/sessions`)
    return data.sessions
  }

  async function endSession(userId: number, sessionId: number): Promise<void> {
    await apiRequest<void>('DELETE', `/users/${userId}/sessions/${sessionId}`)
  }

  async function endAllSessions(userId: number): Promise<void> {
    await apiRequest<void>('DELETE', `/users/${userId}/sessions`)
  }

  return {
    fetchSessions,
    endSession,
    endAllSessions,
    fetchAll,
    fetchInvitations,
    invite,
    resendInvitation,
    cancelInvitation,
    fetchDeactivated,
    changeRole,
    deactivate,
    reactivate,
  }
})
