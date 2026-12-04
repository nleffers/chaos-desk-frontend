// The company's people (GET /users, API repo api#56), for choosing an assignee. Returned, not kept:
// each screen asks when it opens, so the list is never out of date and sign-out has nothing to
// clear.
import { defineStore } from 'pinia'

import { apiRequest, type User } from '@/api'

export const usePeopleStore = defineStore('people', () => {
  async function fetchAll(): Promise<User[]> {
    const data = await apiRequest<{ users: User[] }>('GET', '/users')
    return data.users
  }

  return { fetchAll }
})
