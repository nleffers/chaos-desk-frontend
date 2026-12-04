// The company's people (GET /users, API repo api#56) and, for admins, pending invitations (API
// repo api#57). Returned, not kept: each screen asks when it opens, so the lists are never out of
// date and sign-out has nothing to clear.
import { defineStore } from 'pinia'

import { apiRequest, type Invitation, type Role, type User } from '@/api'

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

  return { fetchAll, fetchInvitations, invite, resendInvitation, cancelInvitation }
})
