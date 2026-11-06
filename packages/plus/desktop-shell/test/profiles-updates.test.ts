import { describe, expect, it } from 'vitest'
import { createProfilesRpcHandlers } from '../src/rpc/profiles-handlers.ts'
import { createUpdatesRpcHandlers } from '../src/rpc/updates-handlers.ts'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('profiles and updates handlers', () => {
	it('reports the default profile ports', () => {
		const h = createProfilesRpcHandlers({
			profiles: () => [{ profile: 'desktop', pagePort: 6391, lanePort: 3091, running: true }],
		})
		expect(h.list_profile_ports({})).toEqual([{ profile: 'desktop', page_port: 6391, lane_port: 3091, running: true }])
	})

	it('persists notice preferences and reports a disabled backend outside packaged builds', async () => {
		const home = mkdtempSync(join(tmpdir(), 'plus-updates-'))
		let checked = 0
		const h = createUpdatesRpcHandlers({
			dshHome: () => home,
			enabled: () => false,
			check: async () => { checked += 1; return { update_available: true, version: '9.9.9' } },
			download: async () => ({ ok: false, reason: 'disabled' }),
			apply: async () => ({ ok: false, reason: 'disabled' }),
		})
		const state = await h.get_update_state({})
		expect(state).toMatchObject({ available: false, backend: 'disabled' })
		expect(checked).toBe(0)
		expect(h.set_update_notice_enabled({ enabled: false }).enabled).toBe(false)
		expect(h.restore_update_notice({})).toMatchObject({ enabled: true, ignored_version: null })
	})
})
