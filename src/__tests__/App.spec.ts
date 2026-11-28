import { describe, it, expect } from 'vitest'
import { h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { mount } from '@vue/test-utils'
import App from '../App.vue'

describe('App', () => {
  it('renders the current route', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { render: () => h('p', 'home route') } }],
    })
    await router.push('/')

    const wrapper = mount(App, { global: { plugins: [router] } })

    expect(wrapper.text()).toContain('home route')
  })
})
